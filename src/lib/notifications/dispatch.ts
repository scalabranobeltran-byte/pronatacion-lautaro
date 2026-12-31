import "server-only";
import { toContact } from "@/lib/contact";
import { toGear } from "@/lib/gear";
import { createAdmin } from "@/lib/supabase/admin";
import type { Row } from "@/lib/types";
import { render } from "./templates";

type Channel = (to: string, msg: { subject: string; html: string; text: string }, template: string, payload: Row) => Promise<void>;
const email: Channel = async (to, m) => {
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject: m.subject, html: m.html, text: m.text }) });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
};
/** Punto de extensión: WhatsApp Business API se agrega como `whatsapp: Channel` usando plantillas aprobadas por Meta; `msg.text` ya trae la dirección y el enlace de Google Maps. */
const channels: Partial<Record<string, Channel>> = { email };

/** Envía lo que haya en cola. Sin proveedor configurado no marca nada como enviado: queda pendiente y visible en Configuración. */
export async function dispatchNotifications() {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return { sent: 0, skipped: "correo sin configurar" };
  const sb = createAdmin(); const { data: st } = await sb.from("settings").select("key,value").in("key", ["contact", "gear"]), val = (k: string) => st?.find((x: Row) => x.key === k)?.value, contact = toContact(val("contact")), gear = toGear(val("gear")); const { data } = await sb.rpc("claim_notifications", { p_limit: 20 }); let sent = 0;
  for (const n of (data ?? []) as Row[]) {
    try {
      const send = channels[n.channel], msg = render(n.template, n.payload, contact, gear);
      if (!send || !msg) throw new Error("Canal o plantilla no disponible");
      await send(n.recipient, msg, n.template, n.payload);
      await sb.from("notifications").update({ status: "enviada", sent_at: new Date().toISOString(), last_error: null }).eq("id", n.id); sent++;
    } catch (e) { await sb.from("notifications").update({ status: "fallida", last_error: String(e).slice(0, 300) }).eq("id", n.id); }
  }
  return { sent };
}
