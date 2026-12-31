"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { friendly } from "@/lib/errors";
import { safePath } from "@/lib/safe-path";
import { firstError, loginSchema, newPasswordSchema, registerSchema, resetSchema } from "@/lib/schemas";
import { SITE } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "@/lib/types";

export async function signIn(input: unknown, back?: string): Promise<Result> {
  const v = loginSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  const sb = await createClient(); const { data, error } = await sb.auth.signInWithPassword(v.data);
  if (error) return { ok: false, error: friendly(error) };
  await sb.rpc("link_my_records");
  const { data: p } = await sb.from("profiles").select("role").eq("id", data.user!.id).maybeSingle();
  revalidatePath("/", "layout");
  redirect(safePath(back, p && ["superadmin", "admin", "recepcion", "profesor"].includes(p.role) ? "/admin" : "/mi-cuenta"));
}
export async function signUp(input: unknown): Promise<Result> {
  const v = registerSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  const { email, password, full_name, phone } = v.data; const sb = await createClient();
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name, phone }, emailRedirectTo: `${SITE.url}/auth/callback` } });
  if (error) return { ok: false, error: friendly(error) };
  if (data.session) { await sb.rpc("link_my_records"); redirect("/mi-cuenta"); }
  return { ok: true, message: `Te enviamos un correo a ${email}. Ábrelo para confirmar tu cuenta.` };
}
export async function requestReset(input: unknown): Promise<Result> {
  const v = resetSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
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
