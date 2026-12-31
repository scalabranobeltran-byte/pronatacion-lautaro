"use server";
import { revalidatePath } from "next/cache";
import { getMe } from "@/lib/auth";
import { friendly } from "@/lib/errors";
import { firstError, profileSchema, rutOk, studentSchema } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "@/lib/types";
const done = (error: { code?: string; message?: string } | null, message: string): Result => { if (error) return { ok: false, error: friendly(error) }; revalidatePath("/", "layout"); return { ok: true, message }; };

export async function saveProfile(input: unknown): Promise<Result> {
  const v = profileSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  const me = await getMe(); if (!me) return { ok: false, error: "Tu sesión venció. Ingresa nuevamente." };
  const sb = await createClient(); const { error } = await sb.from("profiles").update({ ...v.data, rut: v.data.rut || null, birthdate: v.data.birthdate || null }).eq("id", me.id);
  return done(error, "Datos actualizados.");
}
export async function saveStudent(id: string | null, input: unknown): Promise<Result> {
  const v = studentSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  const me = await getMe(); if (!me) return { ok: false, error: "Tu sesión venció. Ingresa nuevamente." };
  const sb = await createClient(); const { error } = id ? await sb.from("students").update(v.data).eq("id", id).eq("guardian_id", me.id) : await sb.from("students").insert({ ...v.data, guardian_id: me.id });
  return done(error, id ? "Cambios guardados." : "Integrante agregado.");
}
export async function removeStudent(id: string): Promise<Result> {
  const me = await getMe(); if (!me) return { ok: false, error: "Tu sesión venció." };
  const sb = await createClient(); const { error } = await sb.from("students").update({ active: false }).eq("id", id).eq("guardian_id", me.id); return done(error, "Integrante quitado.");
}
export async function requestEvaluation(input: unknown): Promise<Result> {
  const d = input as { student?: string; date?: string; message?: string }; if (!d.student) return { ok: false, error: "Selecciona un alumno." };
  const sb = await createClient(); const { error } = await sb.rpc("request_evaluation", { p_student: d.student, p_date: d.date || null, p_message: d.message ?? "" }); return done(error, "Solicitud enviada. Te contactaremos para coordinar la fecha.");
}
export async function requestMembership(input: unknown): Promise<Result> {
  const d = input as { code?: string; rut?: string }; if (!d.code?.trim()) return { ok: false, error: "Ingresa el código de tu organización." }; if (!rutOk(d.rut ?? "")) return { ok: false, error: "El RUT no es válido." };
  const sb = await createClient(); const { data, error } = await sb.rpc("request_org_membership", { p_code: d.code, p_rut: d.rut }); return done(error, `Solicitud enviada a ${data}. Verás las tarifas de convenio cuando la validen.`);
}
