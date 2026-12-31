"use server";
import { createAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "@/lib/types";
export async function getProofUrl(paymentId: string): Promise<Result<{ url: string; mime: string }>> {
  const sb = await createClient(); // RLS decide si esta persona puede ver el pago
  const { data } = await sb.from("v_payments").select("proof_path,proof_mime").eq("id", paymentId).maybeSingle();
  if (!data?.proof_path) return { ok: false, error: "Comprobante no disponible." };
  const { data: s, error } = await createAdmin().storage.from("comprobantes").createSignedUrl(data.proof_path, 300);
  return error ? { ok: false, error: "No pudimos abrir el comprobante." } : { ok: true, data: { url: s.signedUrl, mime: data.proof_mime } };
}
