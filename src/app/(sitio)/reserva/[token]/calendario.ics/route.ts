import { getContact, getGear } from "@/lib/data";
import { toIcs } from "@/lib/ics";
import { createClient } from "@/lib/supabase/server";
import type { BookingView } from "@/lib/types";
/** Quien tiene el enlace de la reserva puede descargar su evento. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; if (!/^[0-9a-f-]{36}$/i.test(token)) return new Response("No encontrada", { status: 404 });
  const sb = await createClient(), [{ data }, contact, gear] = await Promise.all([sb.rpc("get_booking", { p_token: token }), getContact(), getGear()]), b = data as BookingView | null;
  const held = b?.status === "pendiente_pago" && b.payment_method === "presencial"; // paga al llegar: su cupo ya está apartado
  if (!b || !b.sessions.length || !(held || ["confirmada", "pendiente_validacion", "comprobante_solicitado"].includes(b.status))) return new Response("No encontrada", { status: 404 });
  return new Response(toIcs(b, contact, gear), { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `inline; filename="pronatacion-${b.code}.ics"`, "cache-control": "private, no-store" } });
}
