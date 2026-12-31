import { fullAddress, phoneLabel, placeLink, routeLink, type Contact } from "@/lib/contact";
import { gearText, toGear, type Gear } from "@/lib/gear";
import { SITE } from "@/lib/site";
import { clp, fmtDate, fmtDateTime, fmtShort } from "@/lib/utils";
import type { Row } from "@/lib/types";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** En packs, todas las fechas en el orden en que se toman. */
const classes = (p: Row) => ((p.classes?.length ?? 0) > 1 ? `<br><br><b>Tus ${p.classes.length} clases:</b><br>${(p.classes as { date: string; start: string }[]).map((c, i) => `${i + 1}. ${fmtShort(c.date)}, ${esc(c.start)}`).join("<br>")}` : "");
const T: Record<string, (p: Row, g: Gear) => { subject: string; body: string; cta?: string; arrive?: boolean }> = {
  reserva_creada: (p) => p.method === "presencial" ? { subject: `Reserva ${p.code}: pagas en el centro`, body: `Apartamos tu cupo para <b>${esc(p.activity)} – ${esc(p.plan)}</b>. Comienza el ${fmtDateTime(p.date)}. Paga <b>${clp(p.total)}</b> en recepción al llegar, con débito o crédito.${p.expires_at ? ` Guardamos tu cupo hasta las ${fmtDateTime(p.expires_at).slice(-5)}.` : ""} Si no puedes venir, cancela tu reserva para liberar el cupo.`, cta: "Ver reserva", arrive: true } : ({ subject: `Reserva ${p.code} creada`, body: `Apartamos tu cupo para <b>${esc(p.activity)} – ${esc(p.plan)}</b>. Total: <b>${clp(p.total)}</b>.${p.expires_at ? ` Adjunta el comprobante antes de las ${fmtDateTime(p.expires_at).slice(-5)}.` : ""}${classes(p)}`, cta: "Ver reserva y pagar" }),
  comprobante_recibido: (p) => ({ subject: `Recibimos tu comprobante (${p.code})`, body: "Nuestro equipo lo revisará. Tu cupo sigue apartado y te avisaremos cuando el pago esté aprobado.", cta: "Ver estado" }),
  comprobante_solicitado: (p) => ({ subject: `Necesitamos un nuevo comprobante (${p.code})`, body: `Motivo: ${esc(p.reason)}. Tu cupo sigue apartado.`, cta: "Subir comprobante" }),
  pago_aprobado: (p, g) => ({ subject: `Reserva ${p.code} confirmada`, body: `Tu reserva de <b>${esc(p.activity)} – ${esc(p.plan)}</b> está confirmada. Comienza el ${fmtDateTime(p.date)}. Muestra tu código QR en recepción. ${esc(gearText(g))}${classes(p)}`, cta: "Ver código QR", arrive: true }),
  pago_rechazado: (p) => ({ subject: `No pudimos validar tu pago (${p.code})`, body: `Motivo: ${esc(p.reason)}. El cupo fue liberado.`, cta: "Ver detalle" }),
  recordatorio: (p, g) => ({ subject: `Te esperamos: ${p.activity}`, body: `Recuerda tu sesión de <b>${esc(p.activity)}</b> el ${fmtDateTime(p.date)}. ${esc(gearText(g))}`, cta: "Ver código QR", arrive: true }),
  mensualidad_por_vencer: (p) => ({ subject: "Tu mensualidad está por vencer", body: `Tu plan <b>${esc(p.plan)}</b> termina el ${fmtDate(p.ends_on)}. Renueva para conservar tu horario.`, cta: "Ver mi plan" }),
  cancelacion: (p) => ({ subject: `Reserva ${p.code} cancelada`, body: `Tu reserva de ${esc(p.activity)} fue cancelada.` }),
  reagendada: (p) => ({ subject: `Reserva ${p.code} reagendada`, body: `Tu nueva fecha es ${fmtDateTime(p.date)}.`, cta: "Ver reserva", arrive: true }),
  sesion_suspendida: (p) => ({ subject: `Cambio en tu reserva ${p.code}`, body: `La sesión del ${fmtDate(p.day)} fue suspendida. Motivo: ${esc(p.reason)}. Te contactaremos para coordinar.` }),
  cupo_disponible: (p) => ({ subject: `Se liberó un cupo en ${p.activity}`, body: `Hay un cupo para el ${fmtDate(p.day)} a las ${esc(p.time)}. Se asigna por orden de reserva.`, cta: "Reservar ahora" }),
  arriendo_aprobado: (p) => ({ subject: `Arriendo aprobado (${p.code})`, body: `Aprobamos tu solicitud de carriles. Total: <b>${clp(p.total)}</b>.`, cta: "Ver y pagar" }),
  arriendo_rechazado: (p) => ({ subject: "Tu solicitud de arriendo", body: `No pudimos aprobar tu solicitud. ${esc(p.reason)}` }),
};
/** Correo y su versión en texto; el texto sirve también para WhatsApp cuando se conecte ese canal. */
export function render(template: string, p: Row, c: Contact, g: Gear = toGear(null)) {
  const t = T[template]?.(p, g); if (!t) return null;
  const href = p.token ? `${SITE.url}/reserva/${p.token}` : p.slug ? `${SITE.url}/reservar?actividad=${p.slug}&fecha=${p.day}` : SITE.url;
  const go = t.arrive ? routeLink(c) : null, place = t.arrive ? placeLink(c) : null, dir = fullAddress(c);
  const arrive = t.arrive ? `<p style="margin:22px 0 0;padding:16px 18px;background:#F4F7FA;border-radius:12px"><b>Dirección:</b> ${esc(dir)}${c.directions ? `<br>${esc(c.directions)}` : ""}${go ? `<br><a href="${esc(go)}" style="color:#0077B6;font-weight:bold">Cómo llegar con Google Maps</a>` : ""}</p>` : "";
  const html = `<!doctype html><html lang="es-CL"><body style="margin:0;background:#F4F7FA;font-family:Arial,sans-serif;color:#0B2239"><table role="presentation" width="100%"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden"><tr><td style="background:#062B49;padding:20px 28px"><img src="${SITE.url}/img/logo.png" height="52" alt="Pronatación Pioneros Lautaro"></td></tr><tr><td style="padding:28px;font-size:16px;line-height:1.6"><p style="margin:0 0 12px">Hola ${esc(p.name)}:</p><p style="margin:0 0 22px">${t.body}</p>${t.cta ? `<a href="${href}" style="display:inline-block;background:#0077B6;color:#fff;text-decoration:none;font-weight:bold;padding:14px 22px;border-radius:12px">${t.cta}</a>` : ""}${arrive}<p style="margin:26px 0 0;font-size:13px;color:#52667A">${esc(dir)} · WhatsApp ${phoneLabel(c)}</p></td></tr></table></td></tr></table></body></html>`;
  const plain = t.body.replace(/<br>/g, "\n").replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
  const text = [`Hola ${p.name ?? ""}:`, plain, t.cta && `${t.cta}: ${href}`, t.arrive && `Dirección: ${dir}`, place && `Google Maps: ${place}`].filter(Boolean).join("\n\n");
  return { subject: t.subject, html, text };
}
