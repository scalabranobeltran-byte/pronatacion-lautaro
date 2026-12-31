"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { friendly } from "@/lib/errors";
import { getMe, isStaff } from "@/lib/auth";
import { allow, refund, WAIT } from "@/lib/limit";
import { safePath } from "@/lib/safe-path";
import { codeSchema, firstError, loginSchema, newPasswordSchema, registerSchema, resetSchema } from "@/lib/schemas";
import { SITE } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "@/lib/types";

export async function signIn(input: unknown, back?: string): Promise<Result> {
  const v = loginSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  const who = { extra: v.data.email };
  if (!(await allow("accesoRed")) || !(await allow("acceso", who))) return { ok: false, error: WAIT };
  const sb = await createClient(); const { data, error } = await sb.auth.signInWithPassword(v.data);
  if (error) return { ok: false, error: friendly(error) };
  await Promise.all([refund("accesoRed"), refund("acceso", who)]);
  await sb.rpc("link_my_records");
  const { data: p } = await sb.from("profiles").select("role").eq("id", data.user!.id).maybeSingle();
  revalidatePath("/", "layout");
  redirect(safePath(back, p && ["superadmin", "admin", "recepcion", "profesor"].includes(p.role) ? "/admin" : "/mi-cuenta"));
}
export async function signUp(input: unknown): Promise<Result> {
  const v = registerSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  if (!(await allow("cuenta"))) return { ok: false, error: WAIT };
  const { email, password, full_name, phone } = v.data; const sb = await createClient();
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name, phone }, emailRedirectTo: `${SITE.url}/auth/callback` } });
  if (error) return { ok: false, error: friendly(error) };
  if (data.session) { await sb.rpc("link_my_records"); redirect("/mi-cuenta"); }
  return { ok: true, message: `Te enviamos un correo a ${email}. Ábrelo para confirmar tu cuenta.` };
}
export async function requestReset(input: unknown): Promise<Result> {
  const v = resetSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  if (!(await allow("cuenta"))) return { ok: false, error: WAIT };
  const sb = await createClient(); const { error } = await sb.auth.resetPasswordForEmail(v.data.email, { redirectTo: `${SITE.url}/auth/callback?next=/restablecer` });
  if (error && /rate/i.test(error.message)) return { ok: false, error: friendly(error) };
  return { ok: true, message: "Si existe una cuenta con ese correo, recibirás un enlace para crear una nueva contraseña." };
}
export async function setPassword(input: unknown): Promise<Result> {
  const v = newPasswordSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  const sb = await createClient(); const { error } = await sb.auth.updateUser(v.data);
  if (error) return { ok: false, error: /session/i.test(error.message) ? "El enlace venció. Solicita uno nuevo." : friendly(error) };
  redirect("/mi-cuenta");
}
export async function signOut() { const sb = await createClient(); await sb.auth.signOut(); revalidatePath("/", "layout"); redirect("/"); }

/** Primer uso de la verificación en dos pasos: entrega el código QR para la aplicación del teléfono. */
export async function startTwoStep(): Promise<Result<{ id: string; qr: string; secret: string }>> {
  const me = await getMe(); if (!isStaff(me)) return { ok: false, error: "No tienes permiso para realizar esta acción." };
  const sb = await createClient(), { data: list } = await sb.auth.mfa.listFactors();
  if (list?.totp.length) return { ok: false, error: "Ya tienes la verificación activa. Recarga la página." };
  for (const f of list?.all ?? []) await sb.auth.mfa.unenroll({ factorId: f.id }); // intentos anteriores sin terminar
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Panel", issuer: "Pronatación" });
  return error ? { ok: false, error: friendly(error) } : { ok: true, data: { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret } };
}
export async function verifyTwoStep(factorId: string, input: unknown): Promise<Result> {
  const v = codeSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  const me = await getMe(); if (!isStaff(me)) return { ok: false, error: "No tienes permiso para realizar esta acción." };
  if (!(await allow("segundoPaso", { who: me!.id }))) return { ok: false, error: WAIT };
  const sb = await createClient(), { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: v.data.code });
  if (error) return { ok: false, error: /invalid|expired/i.test(error.message) ? "El código no es correcto o ya cambió. Escribe el que muestra ahora la aplicación." : friendly(error) };
  await refund("segundoPaso", { who: me!.id }); revalidatePath("/", "layout"); redirect("/admin");
}
