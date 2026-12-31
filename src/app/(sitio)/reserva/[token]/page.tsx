import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, CalendarX2, CircleX } from "lucide-react";
import { ManageBooking } from "@/components/booking/manage";
import { AutoRefresh, PayPanel } from "@/components/booking/pay-panel";
import { QR } from "@/components/booking/qr";
import { ReceivedCard } from "@/components/booking/received";
import { GearCard } from "@/components/site/gear";
import { ArrivalCard } from "@/components/site/location";
import { Stepper } from "@/components/booking/stepper";
import { SwimProgress } from "@/components/booking/swim/progress";
import { Totals } from "@/components/booking/wizard";
import { Alert, Button, Card, StatusBadge } from "@/components/ui";
import { getCatalog, getGear } from "@/lib/data";
import { toContact, waLink } from "@/lib/contact";
import { visits } from "@/lib/ics";
import { createClient } from "@/lib/supabase/server";
import { SWIM } from "@/lib/swim";
import { clp, fmtLong, fmtShort } from "@/lib/utils";
import type { BookingView } from "@/lib/types";
export const metadata: Metadata = { title: "Tu reserva", robots: { index: false } };
export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ sesion?: string }> }) {
  const [{ token }, { sesion }] = await Promise.all([params, searchParams]); if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  const sb = await createClient(); const [{ data }, { settings, activities }, gear] = await Promise.all([sb.rpc("get_booking", { p_token: token }), getCatalog(), getGear()]);
  const b = data as BookingView | null; if (!b) notFound(); const contact = toContact(settings.contact);
  const onsite = b.payment_method === "presencial", paying = !onsite && ["pendiente_pago", "comprobante_solicitado"].includes(b.status), first = b.sessions[0], multi = b.sessions.length > 2, minor = !!b.guardian_relationship;
  const M = { confirmada: [BadgeCheck, "¡Nos vemos en el agua!", "Tu reserva está confirmada. Muestra el código QR en recepción."], rechazada: [CircleX, "No pudimos validar el pago", b.status_reason ?? ""], expirada: [CalendarX2, "Se acabó el tiempo", onsite ? "No registramos tu pago en el centro y el cupo se liberó. Si llegaste tarde, pregunta en recepción por el próximo horario." : "No recibimos el comprobante a tiempo y el cupo se liberó. Si ya transferiste, escríbenos con tu código de reserva."], cancelada: [CalendarX2, "Reserva cancelada", b.status_reason ?? "El cupo fue liberado."] }[b.status] as [React.ElementType, string, string] | undefined;
  const I = M?.[0], received = b.status === "pendiente_validacion" || (onsite && b.status === "pendiente_pago"), swim = b.kind === "pase" && activities.find((a) => a.id === b.activity_id)?.slug === SWIM, moved = b.status === "confirmada" ? b.sessions.find((s) => s.date === sesion) : undefined;
  const again = swim ? "/reservar?actividad=nado-libre" : "/reservar";
  return <div className="bg-mist pb-24">{swim || moved ? <div className="bg-navy"><div className="wrap py-5"><SwimProgress step={3} done={b.status === "confirmada"} /></div></div> : <Stepper step={b.status === "confirmada" ? 6 : 5} />}<div className="wrap grid gap-6 pt-8 lg:grid-cols-[1fr_22rem]"><div className="min-w-0">
      {moved && <Alert tone="green" className="mb-6 text-base"><strong>Tu sesión quedó reservada:</strong> {fmtLong(moved.date)}, {moved.start} a {moved.end}. Está incluida en tu plan.</Alert>}
      {received && <ReceivedCard b={b} contact={contact} gear={gear} />}
      {M && I && <Card className="mb-6 p-7 text-center sm:p-10"><I className={`mx-auto size-14 ${b.status === "confirmada" ? "text-ok" : b.status === "rechazada" ? "text-bad" : "text-sport"}`} strokeWidth={1.5} /><h1 className="display mt-4 text-3xl sm:text-4xl">{M[1]}</h1><p className="mx-auto mt-3 max-w-md text-soft">{M[2]}</p>
        {["expirada", "rechazada", "cancelada"].includes(b.status) && <div className="mt-6 flex flex-wrap justify-center gap-3"><Button asChild><Link href={again}>Hacer otra reserva</Link></Button><Button asChild variant="outline"><a href={waLink(contact, `Hola, tengo una consulta por mi reserva ${b.code}.`)}>Escribir por WhatsApp</a></Button></div>}
        {b.tickets && <div className="mt-8 flex flex-wrap justify-center gap-5">{b.tickets.map((t) => <figure key={t.n} className="rounded-3xl border p-4"><QR token={t.token} className="size-52" /><figcaption className="mt-2 text-sm font-bold text-navy">{b.people > 1 ? `Persona ${t.n} de ${b.people}` : b.participant_name}</figcaption></figure>)}</div>}</Card>}
      {b.status === "confirmada" && <ArrivalCard b={b} contact={contact} gear={gear} />}{(received || b.status === "confirmada") && <GearCard gear={gear} className="mb-6" />}
      {paying && <><h1 className="display mb-5 text-3xl sm:text-4xl">Falta un paso: la transferencia</h1><PayPanel key={b.status} b={b} /></>}{received && <AutoRefresh />}</div>
    <aside><Card className="p-6 lg:sticky lg:top-24"><div className="flex items-start justify-between gap-3"><div><p className="text-sm text-soft">Código de reserva</p><p className="text-2xl font-extrabold tracking-wide text-navy">{b.code}</p></div></div><div className="mt-2"><StatusBadge status={b.status} /></div>
      <dl className="mt-5 space-y-3 border-t pt-5 text-[15px]">{([...(b.season ? [["Alumno", `${b.participant_name}${b.participant_age ? `, ${b.participant_age} años` : ""}`]] : []), ...(b.season && !minor ? [] : [[minor ? "Apoderado" : "Cliente", b.contact_name]]), ["Actividad", b.activity], ["Plan", b.plan], [multi ? "Periodo" : "Fecha", multi ? `${fmtShort(b.period_start)} al ${fmtShort(b.period_end)}` : first ? fmtLong(first.date) : "—"], ["Horario", [...new Set(visits(b).map((s) => `${s.start} a ${s.end}`))].join(" / ")], ...(b.season ? [] : [["Personas", b.people]])] as [string, React.ReactNode][]).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-soft">{k}</dt><dd className="text-right font-bold text-navy">{v}</dd></div>)}</dl>
      <Totals quote={{ subtotal: b.subtotal, discounts: b.discounts, gift: b.gift_applied }} /><p className="mt-4 flex items-baseline justify-between border-t pt-4"><span className="font-bold">Total</span><strong className="text-2xl font-extrabold text-navy">{clp(b.total)}</strong></p>
      {b.season && multi ? <div className="mt-4 border-t pt-4"><h2 className="font-extrabold">Tus {b.sessions.length} clases</h2><ol className="mt-3 grid grid-cols-2 gap-2 text-sm">{b.sessions.map((s, i) => <li key={i} className="flex items-center gap-2 rounded-xl bg-mist px-2.5 py-2 font-semibold text-navy"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-navy text-xs font-extrabold text-white">{i + 1}</span>{fmtShort(s.date)}</li>)}</ol></div> : multi && <details className="mt-4 border-t pt-4 text-sm"><summary className="font-bold text-sport">Ver las {b.sessions.length} sesiones</summary><ul className="mt-2 grid grid-cols-2 gap-1 text-soft">{b.sessions.map((s, i) => <li key={i}>{fmtShort(s.date)}, {s.start}</li>)}</ul></details>}
      <div className="mt-5"><ManageBooking b={b} horizon={settings.booking_horizon_days ?? 30} /></div></Card></aside></div></div>;
}
