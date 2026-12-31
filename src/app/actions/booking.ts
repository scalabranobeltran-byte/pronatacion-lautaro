"use server";
import { createHash, randomUUID } from "node:crypto";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { friendly } from "@/lib/errors";
import { allow, refund, WAIT } from "@/lib/limit";
import { dispatchNotifications } from "@/lib/notifications/dispatch";
import { bookingSchema, firstError, messageSchema, planSessionSchema, quoteSchema, rentalSchema, waitlistSchema } from "@/lib/schemas";
import { createAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Quote, Result } from "@/lib/types";
import { webCall } from "@/lib/web-call";

const mail = () => after(() => dispatchNotifications().catch((e) => console.error("[correo]", e)));

export async function createBooking(input: unknown): Promise<Result<{ token: string; code: string; status: string; id: string }>> {
  const v = bookingSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  // Las reservas del mesón no se limitan: la base exige permiso para registrarlas.
  const code = !!(v.data.coupon || v.data.gift_card), web = (v.data.source ?? "web") === "web";
  if (web && (!(await allow("reserva")) || (code && !(await allow("codigo"))))) return { ok: false, error: WAIT };
  const { data, error } = await webCall("create_booking", v.data);
  if (error) return { ok: false, error: friendly(error) };
  if (web && code) await refund("codigo");
  mail(); return { ok: true, data };
}
/** Total con cupón o gift card. Solo cuentan los códigos que fallan, así nadie puede adivinarlos por ensayo. */
export async function quoteWithCode(input: unknown): Promise<Result<Quote>> {
  const v = quoteSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  if (!(await allow("codigo"))) return { ok: false, error: WAIT };
  const { data, error } = await webCall("quote_booking", v.data);
  if (error) return { ok: false, error: friendly(error) };
  await refund("codigo");
  return { ok: true, data: data as Quote };
}

/** Usa una sesión pendiente del plan mensual en otro horario, sin cobro. Las condiciones las valida la base de datos. */
export async function usePlanSession(input: unknown): Promise<Result<{ token: string; code: string; date: string; time: string }>> {
  const v = planSessionSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  const sb = await createClient(); const { data, error } = await sb.rpc("use_plan_session", { p: v.data });
  if (error) return { ok: false, error: friendly(error) };
  mail(); return { ok: true, data };
}

const MAX = 4 * 1024 * 1024;
/** El tipo se decide por el contenido real del archivo, no por su nombre ni por lo que declare el navegador. */
function sniff(b: Buffer) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return ["image/jpeg", "jpg"];
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return ["image/png", "png"];
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return ["application/pdf", "pdf"];
  return null;
}
export async function uploadProof(token: string, form: FormData): Promise<Result> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return { ok: false, error: "La reserva no existe." };
  const file = form.get("file"); if (!(file instanceof File) || !file.size) return { ok: false, error: "Selecciona un archivo." };
  if (file.size > MAX) return { ok: false, error: "El archivo supera los 4 MB." };
  if (!(await allow("comprobante"))) return { ok: false, error: WAIT };
  const buf = Buffer.from(await file.arrayBuffer()), type = sniff(buf); if (!type) return { ok: false, error: "Formato no admitido. Usa JPG, PNG o PDF." };
  const admin = createAdmin();
  const { data: b } = await admin.rpc("get_booking", { p_token: token });
  if (!b || !["pendiente_pago", "comprobante_solicitado"].includes(b.status)) return { ok: false, error: b?.status === "expirada" ? "El plazo venció y los cupos fueron liberados." : "Esta reserva no está esperando un comprobante." };
  if (b.payment_method === "presencial") return { ok: false, error: "Esta reserva se paga en el centro, no por transferencia." };
  const path = `${b.id}/${randomUUID()}.${type[1]}`;
  const up = await admin.storage.from("comprobantes").upload(path, buf, { contentType: type[0] });
  if (up.error) { console.error("[storage]", up.error.message); return { ok: false, error: "No pudimos guardar el archivo. Intenta nuevamente." }; }
  const { error } = await admin.rpc("submit_proof", { p_token: token, p_path: path, p_mime: type[0], p_size: buf.length, p_sha256: createHash("sha256").update(buf).digest("hex") });
  if (error) { await admin.storage.from("comprobantes").remove([path]); return { ok: false, error: friendly(error) }; }
  mail(); revalidatePath(`/reserva/${token}`); return { ok: true, message: "Recibimos tu comprobante." };
}
export async function cancelBooking(token: string, reason?: string): Promise<Result> {
  const sb = await createClient(); const { error } = await sb.rpc("cancel_booking", { p_token: token, p_reason: reason || null });
  if (error) return { ok: false, error: friendly(error) };
  mail(); revalidatePath("/", "layout"); return { ok: true, message: "Reserva cancelada." };
}
export async function rescheduleBooking(token: string, date: string, time: string): Promise<Result> {
  const sb = await createClient(); const { error } = await sb.rpc("reschedule_booking", { p_token: token, p_date: date, p_time: time });
  if (error) return { ok: false, error: friendly(error) };
  mail(); revalidatePath("/", "layout"); return { ok: true, message: "Reserva reagendada." };
}
export async function joinWaitlist(input: unknown): Promise<Result> {
  const v = waitlistSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  if (!(await allow("formulario"))) return { ok: false, error: WAIT };
  const { error } = await webCall("join_waitlist", { ...v.data, phone: v.data.phone ?? "" });
  return error ? { ok: false, error: friendly(error) } : { ok: true, message: "Listo. Te escribiremos si se libera un cupo." };
}
export async function sendMessage(input: unknown): Promise<Result> {
  const v = messageSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  if (!(await allow("formulario"))) return { ok: false, error: WAIT };
  const { error } = await webCall("submit_contact", v.data);
  return error ? { ok: false, error: friendly(error) } : { ok: true, message: "Recibimos tu mensaje. Te responderemos a la brevedad." };
}
export async function submitRental(input: unknown): Promise<Result> {
  const v = rentalSchema.safeParse(input); if (!v.success) return { ok: false, error: firstError(v.error) };
  if (!(await allow("formulario"))) return { ok: false, error: WAIT };
  const { error } = await webCall("submit_rental", v.data);
  return error ? { ok: false, error: friendly(error) } : { ok: true, message: "Recibimos tu solicitud. El equipo revisará la disponibilidad de carriles y te contactará." };
}
