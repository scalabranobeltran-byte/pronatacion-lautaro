import Link from "next/link";
import { Check, Navigation, QrCode } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { Badge, Button, Card } from "@/components/ui";
import { routeLink, waLink, type Contact } from "@/lib/contact";
import type { Gear } from "@/lib/gear";
import { googleCalendar, visits } from "@/lib/ics";
import type { BookingView } from "@/lib/types";
import { clp, cn, fmtDateTime, fmtLong, fmtShort, todayCL } from "@/lib/utils";
import { CalendarButton } from "./calendar-button";
import { CopyText } from "./copy-text";

const ext = { target: "_blank", rel: "noopener" } as const;
/** Cómo llegar, calendario y WhatsApp: las tres acciones que siguen a una reserva. */
export function BookingActions({ b, contact: c, gear, className }: { b: BookingView; contact: Contact; gear: Gear; className?: string }) {
  const route = routeLink(c);
  return <div className={cn("grid gap-3 sm:grid-cols-2", className)}><Button asChild size="lg" className="px-3 sm:col-span-2">{route ? <a href={route} {...ext}><Navigation />Cómo llegar</a> : <Link href="/como-llegar"><Navigation />Cómo llegar</Link>}</Button>
    <CalendarButton token={b.token} google={googleCalendar(b, c, gear, todayCL())} many={visits(b).length > 1} /><Button asChild size="lg" className="bg-[#157F3F] px-3 shadow-none hover:bg-[#106732]"><a href={waLink(c, `Hola, tengo una consulta por mi reserva ${b.code}.`)} {...ext}><WhatsAppIcon />Consultar por WhatsApp</a></Button></div>;
}

/** Reserva recibida con el pago en revisión, o por pagar en recepción: el cupo está apartado, pero el QR no existe hasta que el equipo registra el pago. */
export function ReceivedCard({ b, contact, gear }: { b: BookingView; contact: Contact; gear: Gear }) {
  const l = visits(b), v = l[0], one = l.length === 1, payroll = b.payment_method === "planilla", onsite = b.payment_method === "presencial";
  const rows: [string, React.ReactNode][] = [["Actividad", `${b.activity}${b.season || b.kind !== "pase" ? ` · ${b.plan}` : ""}`], [one ? "Fecha" : "Periodo", v ? (one ? fmtLong(v.date).replace(/^./, (x) => x.toUpperCase()) : `${fmtShort(b.period_start)} al ${fmtShort(b.period_end)}`) : "—"], ["Horario", v ? [...new Set(l.map((x) => `${x.start} a ${x.end}`))].join(" / ") : "—"], b.season ? ["Alumno", b.participant_name] : ["Asistentes", b.people === 1 ? "1 persona" : `${b.people} personas`]];
  return <Card className="rise mb-6 overflow-hidden rounded-3xl">
    <div className="relative isolate overflow-hidden bg-navy px-6 pb-9 pt-8 text-center text-white sm:px-10 sm:pb-11 sm:pt-10"><svg viewBox="0 0 600 260" preserveAspectRatio="xMidYMin slice" className="absolute inset-0 -z-10 size-full" aria-hidden><g fill="none" stroke="#00B4D8" strokeWidth="1.5">{[60, 105, 160, 225, 300].map((r, i) => <circle key={r} cx="300" cy="68" r={r} opacity={0.3 - i * 0.05} />)}</g></svg>
      <span className="pop mx-auto grid size-18 place-items-center rounded-full bg-aqua text-navy"><Check className="size-9" strokeWidth={3} /></span><h1 className="display mt-5 text-[1.9rem] text-white sm:text-[2.6rem]">{onsite ? "¡Tu cupo está reservado!" : "¡Hemos recibido tu reserva!"}</h1>
      <p className="mx-auto mt-3 max-w-md text-white/85">{onsite ? `Paga ${clp(b.total)} en recepción al llegar, con débito o crédito.${b.expires_at ? ` Guardamos tu cupo hasta las ${fmtDateTime(b.expires_at).slice(-5)}.` : ""}` : payroll ? "Tu cupo está apartado. Te avisaremos cuando se autorice el descuento por planilla." : "Tu cupo sigue apartado mientras revisamos el comprobante. Te avisaremos por correo cuando el pago esté aprobado."}</p></div>
    <div className="p-5 sm:p-8"><div className="grid gap-3 sm:grid-cols-2"><div className="rounded-2xl bg-mist p-4"><p className="text-sm text-soft">Número de reserva</p><p className="mt-0.5 flex items-center justify-between gap-2 text-2xl font-extrabold tracking-wide text-navy">{b.code}<CopyText text={b.code} label="Copiar número de reserva" /></p></div>
        <div className="rounded-2xl bg-mist p-4"><p className="text-sm text-soft">Estado del pago</p><p className="mt-2.5"><Badge tone="orange" className="px-3 py-1.5 text-sm">{onsite ? "Pagas en el centro" : payroll ? "Esperando a tu convenio" : "En revisión"}</Badge></p></div></div>
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">{rows.map(([k, x]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="font-bold text-navy">{x}</dd></div>)}</dl>
      <p className="mt-6 flex items-start gap-3 rounded-2xl border border-[#BFE7F2] bg-foam p-4 text-[15px] text-ink"><QrCode className="mt-0.5 size-5 shrink-0 text-sport" />{onsite ? "Muestra tu número de reserva en recepción. Tu código QR de acceso aparecerá aquí apenas registremos el pago." : "Tu código QR de acceso aparecerá aquí apenas el equipo apruebe el pago."}</p>
      <BookingActions b={b} contact={contact} gear={gear} className="mt-6" /></div></Card>;
}
