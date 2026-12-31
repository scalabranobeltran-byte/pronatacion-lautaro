"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarCheck2, CalendarX2, CreditCard, RefreshCw, Ticket, Waves } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { createBooking, joinWaitlist, usePlanSession as spendPlanSession } from "@/app/actions/booking";
import { SmartForm } from "@/components/site/form";
import { GearCard } from "@/components/site/gear";
import { WhatsAppIcon } from "@/components/site/icons";
import { Alert, Button, Card, Dialog, Field, Input, Select, Textarea } from "@/components/ui";
import { toContact, waLink } from "@/lib/contact";
import { friendly } from "@/lib/errors";
import { GEAR_DECLARATION, toGear } from "@/lib/gear";
import { contactSchema, waitlistSchema, type ContactInput } from "@/lib/schemas";
import { getQuote } from "@/lib/quote";
import { bestPromo, canPick, freeSpots, hoursText, lookOf, passes, peopleText, toSlot, type GroupPromo, type Hours, type SwimPlan, type SwimRow, type SwimSlot } from "@/lib/swim";
import { addDays, clp, cn, DOW, fmtLong, fmtShort, isoDow, todayCL } from "@/lib/utils";
import type { Activity, Me, Plan, Quote, Row } from "@/lib/types";
import { useLive } from "../calendar";
import { holdUntil, PayChoice, type PayMethod } from "../pay-choice";
import { CodeBox, Pick } from "../wizard";
import { DateStrip, DurationCards, PeopleStepper, PromoNote, SlotPicker, Title, type DayInfo } from "./parts";
import { SwimProgress } from "./progress";
import { safely } from "@/lib/safely";

type Props = { activity: Activity; plans: Plan[]; settings: Row; me: Me | null; students: Row[]; promos: GroupPromo[]; mine: SwimPlan[]; holidays: Record<string, string>; init: { plan?: string; fecha?: string; hora?: string; personas?: string } };
type Err = { code?: string; message?: string } | null;
const Up = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const LOST = /cupo|comenz|bloque|sesi[oó]n|horario|disponible|fecha/i;

export function SwimFlow({ activity, plans, settings, me, students, promos, mine, holidays, init }: Props) {
  const router = useRouter(), contact = toContact(settings.contact), gear = toGear(settings.gear), needGear = gear.items.length > 0;
  const today = todayCL(), last = addDays(today, settings.booking_horizon_days ?? 30), maxPeople: number = settings.max_people_per_booking ?? 10;
  const { one, two } = passes(plans, activity.id);
  const [step, setStep] = useState(1); const [hours, setHours] = useState<Hours>(init.plan && init.plan === two?.code ? 2 : 1); const [people, setPeople] = useState(Math.min(Math.max(+(init.personas ?? 1) || 1, 1), maxPeople));
  const [date, setDate] = useState<string | null>(init.fecha && init.fecha >= today && init.fecha <= last ? init.fecha : null); const [time, setTime] = useState<string | null>(init.hora ?? null);
  const [planId, setPlanId] = useState<string | null>(null); const [source, setSource] = useState<string | null>(null); const my = mine.find((m) => m.id === planId) ?? null;
  const [data, setData] = useState<ContactInput | null>(null); const [student, setStudent] = useState<string | null>(null); const [gearOk, setGearOk] = useState(false); const [gearErr, setGearErr] = useState(false); const gearBox = useRef<HTMLInputElement>(null);
  const [coupon, setCoupon] = useState(""); const [gift, setGift] = useState(""); const [codes, setCodes] = useState({ coupon: "", gift_card: "" }), [codesOpen, setCodesOpen] = useState(false); const [pay, setPay] = useState<PayMethod>("transferencia");
  const [quote, setQuote] = useState<{ key: string; q: Quote } | null>(null); const [qErr, setQErr] = useState<string | null>(null); const [lost, setLost] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [wait, setWait] = useState<SwimSlot | null>(null);
  const top = useRef<HTMLDivElement>(null), slotsBox = useRef<HTMLElement>(null), idem = useRef("");
  const form = useForm<ContactInput>({ resolver: zodResolver(contactSchema) as never, defaultValues: { name: me?.full_name ?? "", email: me?.email ?? "", phone: me?.phone ?? "", participant_name: "", notes: "" } }), fe = form.formState.errors;

  const { slots: rows, error: loadErr, reload } = useLive<SwimRow>("swim_availability", { p_from: today, p_to: last }, activity.id, "cupos-nado-libre");
  const block: Hours = my ? my.blocks : hours, n = my ? 1 : people, pass = hours === 2 && two ? two : one!;
  const soon = !!rows?.length && rows.every((r) => ["sin_habilitar", "cerrado", "sin_configurar"].includes(r.state_2)) && rows.some((r) => r.state_2 === "sin_habilitar"); // 2 horas sin intervalo definido
  const unset = !!rows?.length && rows.every((r) => r.state === "sin_configurar" || r.state === "cerrado") && rows.some((r) => r.state === "sin_configurar"), blocked = unset || (block === 2 && soon);
  const all = useMemo(() => { const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" }).format(new Date()); return rows?.map((r) => toSlot(r, block)).filter((s) => s.state !== "sin_bloque" && !(s.date === today && s.start <= clock)) ?? null; }, [rows, block, today]);
  // Un plan solo permite sus días, dentro de su vigencia, y una sesión por día.
  const booked = (d: string) => my?.sessions.find((s) => s.date === d && !s.suspended);
  const allowed = (d: string) => !my || (d >= my.starts_on && d <= my.ends_on && my.weekdays.includes(isoDow(d)) && (!booked(d) || !!booked(d)!.usable));
  const info = (d: string): DayInfo | null => { if (!all) return null; if (!allowed(d)) return { state: "fuera" }; const l = all.filter((s) => s.date === d); return { state: l.some((s) => canPick(s, n)) ? "ok" : l.some((s) => ["completo", "insuficiente"].includes(lookOf(s, n))) ? "completo" : "cerrado", holiday: holidays[d] }; };
  const day = all && date ? all.filter((s) => s.date === date) : null, slot = day?.find((s) => s.start === time) ?? null, ready = !!slot && canPick(slot, n) && allowed(slot.date);

  // Parte en el primer día con cupos; si un horario elegido deja de estar disponible, lo avisa y conserva el resto.
  const loaded = useRef(false);
  useEffect(() => { if (!all?.length) return; const first = !loaded.current; loaded.current = true; if (!date || !allowed(date) || (first && info(date)?.state !== "ok")) { for (let d = today; d <= last; d = addDays(d, 1)) if (info(d)?.state === "ok") { if (d !== date) setDate(d); break; } } }, [all, planId, n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!all || !time || !date || ready) return; const s = all.find((x) => x.date === date && x.start === time);
    setTime(null); setLost(!s ? "Ese horario no está disponible con tu selección. Elige otro." : s.remaining > 0 && s.remaining < n ? `A las ${s.start} ${s.remaining === 1 ? "queda 1 cupo" : `quedan ${s.remaining} cupos`}. Elige otro horario para ${peopleText(n)}.` : `El horario de las ${s.start} ya no tiene cupos. Elige otro.`); if (step > 1 && !busy) go(1, "slots");
  }, [all, time, date, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const params = useMemo(() => (my ? null : { plan_id: pass.id, people, date: ready ? date : null, time: ready ? time : null, coupon: codes.coupon, gift_card: codes.gift_card, email: data?.email ?? me?.email ?? null }), [my, pass.id, people, ready, date, time, codes, data, me]); const key = JSON.stringify(params);
  useEffect(() => {
    if (!params) return; let live = true; setQErr(null);
    getQuote(params).then(({ data: q, error }: { data: Quote | null; error: Err }) => { if (!live) return; if (q) setQuote({ key, q }); setQErr(error ? friendly(error) : null); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { idem.current = crypto.randomUUID(); }, [key, planId]);
  // El total cambia al instante con las mismas reglas del servidor, que enseguida entrega el valor definitivo.
  const guess = bestPromo(promos, pass.id, people), q: Quote = quote?.key === key ? quote.q : { sessions: [], available: false, unit: pass.price, subtotal: pass.price * people, discounts: guess ? [{ promotion_id: guess.p.id, description: guess.p.name, amount: guess.free * pass.price }] : [], gift: 0, total: pass.price * people - (guess ? guess.free * pass.price : 0) };
  const group = q.discounts.find((d) => promos.some((p) => p.id === d.promotion_id)), total = my ? 0 : q.total, dropped = step === 3 && !my && !!guess && quote?.key === key && !group;

  const invite = !my && people < maxPeople && (!ready || slot!.remaining > people) && promos.some((p) => freeSpots(p, pass.id, people + 1) > freeSpots(p, pass.id, people));

  const usable = my?.sessions.filter((s) => s.usable) ?? [], own = date ? booked(date) : undefined;
  const near = date ? [...usable].sort((a, b) => +b.suspended - +a.suspended || Math.abs(+new Date(a.date) - +new Date(date)) - Math.abs(+new Date(b.date) - +new Date(date)))[0] : usable[0];
  const from = own?.usable ? own : usable.find((s) => s.date === source) ?? near, same = !!my && !!from && !!slot && from.date === slot.date && from.start === slot.start && !from.suspended;

  function go(k: number, at?: "slots") { setErr(null); setStep(k); requestAnimationFrame(() => (at === "slots" ? slotsBox.current : top.current)?.scrollIntoView({ block: "start" })); }
  const change = (id: string) => { setErr(null); setStep(1); requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "center" })); };
  const pick = (t: string) => { setLost(null); setTime(t); }, pickDay = (d: string) => { setLost(null); setDate(d); if (!all?.some((s) => s.date === d && s.start === time && canPick(s, n))) setTime(null); };
  const setN = (k: number) => { setLost(null); setPeople(Math.min(Math.max(k, 1), maxPeople)); };
  const usePlan = (id: string | null) => { setPlanId(id); setSource(null); setTime(null); setLost(null); };
  const kid = students.find((s) => s.id === student), who = my ? my.participant : kid?.full_name || data?.participant_name || data?.name;
  const loginBack = `/ingresar?volver=${encodeURIComponent(`/reservar?${new URLSearchParams({ actividad: activity.slug, plan: pass.code, personas: String(people), ...(date && { fecha: date }), ...(time && { hora: time }) })}`)}`;

  function toStep2() { if (blocked) return; if (!ready || same || (my && !from)) { if (!ready) setLost("Elige un horario para continuar."); slotsBox.current?.scrollIntoView({ block: "start" }); return; } setLost(null); go(2); }
  function gearFine() { if (!needGear || gearOk) return true; setGearErr(true); gearBox.current?.focus({ preventScroll: true }); gearBox.current?.scrollIntoView({ block: "center" }); return false; }
  const toStep3 = () => { if (my) { if (gearFine()) go(3); return; } form.handleSubmit((d) => { setData(d); if (gearFine()) go(3); }, () => gearErr || setGearErr(needGear && !gearOk))(); };
  async function confirm() {
    if (busy || !slot || (!my && !data)) return; setBusy(true); setErr(null);
    const r = my ? await safely(spendPlanSession({ membership: my.id, from: from!.date, date: slot.date, time: slot.start, gear_accepted: gearOk || !needGear }))
      : await safely(createBooking({ ...data, ...params, email: data!.email, gear_accepted: gearOk, participant_name: kid && people > 1 ? kid.full_name : data!.participant_name, student_id: kid && people === 1 ? kid.id : null, payment_method: settings.onsite_pay ? pay : "transferencia", idempotency_key: idem.current }), "No pudimos confirmar tu reserva. Revisa tu conexión y presiona el botón de nuevo: si ya había quedado guardada, no se duplicará.");
    if (r.ok) { router.push(`/reserva/${r.data!.token}${my ? `?sesion=${slot.date}` : ""}`); return; }
    setBusy(false); reload(); if (/sin cupos|comenz|segundo bloque|no está disponible|no existe/i.test(r.error) && LOST.test(r.error)) { setTime(null); setLost(r.error); go(1, "slots"); } else setErr(r.error);
  }

  const next = step === 1 ? { label: ready ? "Continuar" : "Elige un horario", run: toStep2, off: blocked } : step === 2 ? { label: "Continuar", run: toStep3, off: false } : { label: my ? "Reservar con mi plan" : total === 0 || (settings.onsite_pay && pay === "presencial") ? "Confirmar reserva" : "Confirmar y pagar", run: confirm, off: !ready || same || !!qErr || (!my && quote?.key !== key) };
  const ask = waLink(contact, "Hola, necesito ayuda para reservar nado libre.");

  return <div ref={top} className="scroll-mt-[4.5rem] bg-mist pb-40 sm:pb-36">
    <div className="relative isolate overflow-hidden bg-navy text-white"><Image src="/img/carriles.jpg" alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[50%_72%] opacity-60" /><div className="absolute inset-0 -z-10 bg-linear-to-r from-navy via-navy/90 to-navy/40" />
      <div className={cn("wrap pt-6 sm:pt-9", step === 1 ? "pb-11 sm:pb-14" : "pb-6 sm:pb-7")}>
        {step === 1 ? <><h1 className="display text-[2rem] text-white sm:text-5xl">Reserva tu nado libre</h1><p className="mb-6 mt-2 text-[15px] text-white/85 sm:mb-8 sm:text-lg">Elige tu horario y disfruta del agua a tu ritmo.</p></> : null}
        <SwimProgress step={step} onStep={(k) => go(k)} /></div></div>

    {step === 1 && <div className="wrap relative -mt-6 space-y-7 sm:-mt-8 sm:space-y-9">
      {mine.length > 0 && <section aria-labelledby="t-modo" className="rounded-3xl border bg-white p-4 shadow-lift sm:p-6"><h2 id="t-modo" className="text-lg font-extrabold">¿Cómo quieres reservar?</h2>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">{[...mine.map((m) => ({ id: m.id as string | null, I: Ticket, t: "Usar mi plan", d: `${m.plan}${mine.length > 1 ? ` · ${m.participant}` : ""}`, k: m.sessions.filter((s) => s.usable).length })), { id: null, I: CreditCard, t: "Comprar un pase", d: "Para mí o para un grupo", k: null }].map(({ id, I, t, d, k }) => <button key={id ?? "pase"} type="button" aria-pressed={planId === id} onClick={() => usePlan(id)} className={cn("flex items-center gap-3.5 rounded-2xl border-2 p-3.5 text-left transition", planId === id ? "border-aqua bg-foam" : "border-line hover:border-aqua")}><I className="size-6 shrink-0 text-sport" /><span className="min-w-0"><strong className="block text-navy">{t}</strong><span className="block text-sm text-soft">{d}</span>{k !== null && <span className="block text-sm font-bold text-ok">{k === 1 ? "1 sesión disponible" : `${k} sesiones disponibles`}</span>}</span></button>)}</div>
        {my && <div className="rise mt-4 border-t pt-4"><p className="text-[15px] text-soft">Tu plan ya incluye estas sesiones con cupo reservado. Elige una y úsala en otro día u horario, sin pagar de nuevo: {my.weekdays.length === 7 ? "cualquier día" : my.weekdays.map((d) => DOW[d].toLowerCase()).join(", ")}, hasta el {fmtLong(my.ends_on)}.</p>
          {usable.length ? <Field label="Sesión que vas a usar" className="mt-3 max-w-md" hint={from?.suspended ? "Esta sesión fue suspendida por el centro: puedes recuperarla." : my.hours ? `Los cambios se hacen con al menos ${my.hours} horas de anticipación.` : undefined}><Select value={from?.date ?? ""} disabled={!!own?.usable} onChange={(e) => setSource(e.target.value)}>{usable.map((s) => <option key={s.date} value={s.date}>{Up(fmtLong(s.date))}, {s.start}{s.suspended ? " (suspendida)" : ""}</option>)}</Select></Field>
            : <Alert tone="orange" className="mt-3">{my.sessions.length && my.hours === null ? "El cambio de sesiones se coordina con el equipo." : "No te quedan sesiones que se puedan cambiar en línea."} <a className="font-extrabold underline" href={waLink(contact, `Hola, quiero cambiar una sesión de mi plan ${my.plan}.`)} target="_blank" rel="noopener">Escríbenos por WhatsApp</a>.</Alert>}</div>}</section>}

      {!my && <div className="grid gap-3 sm:gap-4 lg:grid-cols-[1.7fr_1fr]"><section aria-labelledby="t-duracion" id="duracion"><h2 id="t-duracion" className="sr-only">¿Cuánto quieres nadar?</h2><DurationCards one={one!} two={two} value={hours} onChange={(h) => { setLost(null); setHours(h); }} soon={soon} /></section>
        <section id="personas" aria-label="Cantidad de personas" className="flex flex-col gap-3 sm:gap-4"><PeopleStepper value={people} max={maxPeople} unit={q.unit} total={q.total} onChange={setN} wide={!group && !invite} />
          <PromoNote invite={invite} people={people} applied={group ? { free: Math.round(group.amount / q.unit), amount: group.amount } : null} subtotal={q.subtotal} onAdd={() => setN(people + 1)} /></section></div>}

      {blocked ? <Card className="rounded-3xl p-7 text-center sm:p-10"><CalendarX2 className="mx-auto size-11 text-sport" strokeWidth={1.6} /><h2 className="mt-4 text-xl font-extrabold">{unset ? "Aún no publicamos los cupos en línea" : "Las 2 horas se reservan por WhatsApp"}</h2><p className="mx-auto mt-2 max-w-md text-soft">{unset ? "Escríbenos y coordinamos tu reserva." : "Escríbenos y te ayudamos, o elige 1 hora para reservar aquí."}</p><Button asChild size="lg" className="mt-6 bg-[#157F3F] shadow-none hover:bg-[#106732]"><a href={waLink(contact, `Hola, quiero reservar nado libre${unset ? "" : " por 2 horas"}.`)} target="_blank" rel="noopener"><WhatsAppIcon />Reservar por WhatsApp</a></Button></Card> : <>
        <section id="fecha" aria-labelledby="t-fecha"><DateStrip title={<Title id="t-fecha">¿Qué día vienes?</Title>} min={today} max={last} value={date} info={info} onChange={pickDay} /></section>
        <section id="horario" ref={slotsBox} aria-labelledby="t-horario" className="scroll-mt-24"><Title id="t-horario" side={date && <span className="font-bold text-sport first-letter:uppercase">{date === today ? "Hoy, " : ""}{fmtLong(date)}</span>}>¿A qué hora?</Title>
          {lost && <Alert tone="orange" className="mb-4">{lost}</Alert>}{same && <Alert tone="orange" className="mb-4">Esa es tu sesión actual. Elige otro horario.</Alert>}
          {loadErr && !rows ? <Alert tone="red">No pudimos cargar los horarios. <button className="font-extrabold underline" onClick={reload}>Reintentar</button></Alert>
            : <SlotPicker slots={all ? day ?? [] : null} people={n} value={time} onChange={pick} onWait={my ? undefined : setWait} />}
          {all && date && !day?.length && <p className="text-soft">No hay horarios disponibles ese día.</p>}
          {slot?.pause && <p className="rise mt-4 text-sm text-soft">Son dos bloques seguidos: {slot.start} a {slot.pause[0]} y {slot.pause[1]} a {slot.end}. {settings.double_block_note}</p>}
          <p className="mt-4 flex items-center gap-2 text-[13px] text-soft"><RefreshCw className="size-3.5 shrink-0" />Los cupos se actualizan en tiempo real.</p></section></>}

      <Monthly plans={plans.filter((p) => p.activity_id === activity.id)} />
      <p className="text-center text-[15px] text-soft">¿Buscas otra cosa? <Link href="/reservar" className="font-bold text-sport underline underline-offset-2">Ver todas las actividades</Link> o <a href={ask} target="_blank" rel="noopener" className="font-bold text-sport underline underline-offset-2">pregúntanos por WhatsApp</a>.</p>
    </div>}

    {step > 1 && slot && <div className="wrap max-w-3xl! pt-6 sm:pt-8 lg:max-w-[68rem]!">
      {step === 2 && <div className="rise"><h1 className="display text-[1.75rem] sm:text-4xl">Tus datos</h1><div className="grid items-start gap-6 lg:mt-1 lg:grid-cols-[1.15fr_1fr]"><div><Brief slot={slot} n={n} onChange={() => go(1)} />
        <Card className="mt-4 rounded-3xl p-5 sm:p-7">{my ? <dl className="grid gap-4 sm:grid-cols-2">{[["Asiste", my.participant], ["Correo", me?.email], ["Plan", my.plan]].map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="font-bold text-navy [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>
          : <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); toStep3(); }}>
            <Field label="Nombre completo" error={fe.name?.message} className="sm:col-span-2"><Input autoComplete="name" autoCapitalize="words" enterKeyHint="next" {...form.register("name")} /></Field>
            <Field label="Teléfono" error={fe.phone?.message}><Input type="tel" inputMode="tel" autoComplete="tel" enterKeyHint="next" placeholder="+56 9 1234 5678" {...form.register("phone")} /></Field>
            <Field label="Correo electrónico" error={fe.email?.message} hint="Aquí recibirás la confirmación."><Input type="email" inputMode="email" autoComplete="email" enterKeyHint="done" readOnly={!!me} {...form.register("email")} /></Field>
            {students.length > 0 && <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm font-bold text-navy">¿Quién nada?</legend><div className="flex flex-wrap gap-2"><Pick on={!student} onClick={() => setStudent(null)}>Yo</Pick>{students.map((s) => <Pick key={s.id} on={student === s.id} onClick={() => setStudent(s.id)}>{s.full_name}</Pick>)}</div></fieldset>}
            <details className="sm:col-span-2 [&[open]>summary]:mb-4"><summary className="inline-flex min-h-11 items-center text-[15px] font-bold text-sport">¿Es para otra persona o tienes un comentario?</summary><div className="grid gap-4 sm:grid-cols-2">{!student && <Field label="Nombre de quien asistirá (opcional)"><Input autoComplete="off" {...form.register("participant_name")} /></Field>}<Field label="Comentarios (opcional)" className={cn(student && "sm:col-span-2")}><Textarea className="min-h-12" rows={1} {...form.register("notes")} /></Field></div></details><button className="hidden" /></form>}</Card>
        {!me && <p className="mt-3 text-sm text-soft">No necesitas una cuenta. ¿Ya tienes una? <Link href={loginBack} className="font-bold text-sport underline">Ingresa</Link> y completamos tus datos.</p>}</div>
        {needGear && <GearCard gear={gear} className="lg:mt-4"><div className={cn("border-t border-[#CFEAF3] p-5 sm:px-7", gearErr && "bg-bad-bg")}><label className="flex cursor-pointer items-start gap-3.5 font-bold text-navy"><input ref={gearBox} type="checkbox" checked={gearOk} onChange={(e) => { setGearOk(e.target.checked); setGearErr(false); }} aria-invalid={gearErr} aria-describedby={gearErr ? "falta-implementos" : undefined} className="mt-0.5 size-6 shrink-0 accent-sport" /><span>{GEAR_DECLARATION}</span></label>{gearErr && <p id="falta-implementos" role="alert" className="mt-2 pl-9 text-sm font-bold text-bad">Marca esta casilla para continuar con tu reserva.</p>}</div></GearCard>}</div></div>}

      {step === 3 && <div className="rise"><h1 className="display text-[1.75rem] sm:text-4xl">Revisa tu reserva</h1><div className="mt-4 grid items-start gap-4 sm:mt-5 lg:grid-cols-[1.15fr_1fr] lg:gap-6">
        <Card className="overflow-hidden rounded-3xl"><div className="flex items-center gap-4 bg-navy p-4 text-white sm:px-7"><span className="relative size-14 shrink-0 overflow-hidden rounded-2xl"><Image src="/img/carriles.jpg" alt="" fill sizes="56px" className="object-cover object-[50%_80%]" /></span><span><span className="block text-sm text-white/75">Actividad</span><strong className="text-xl font-extrabold">{activity.name}</strong></span></div>
          <dl className="divide-y px-5 py-1 sm:px-7">{([["Fecha", Up(fmtLong(slot.date)), "fecha", "fecha"], ["Hora de entrada", slot.start, "horario", "horario"], ["Hora de salida", slot.end, null], ["Duración", hoursText(block), my ? null : "duracion", "duración"], ["Personas", my ? "1" : String(people), my ? null : "personas", "personas"], ["Asiste", who, my ? null : "datos", "datos"], ...(my ? [["Sesión usada", from ? `${fmtShort(from.date)}, ${from.start}` : "—", "t-modo", "sesión del plan"]] : [])] as [string, React.ReactNode, string | null, string?][]).map(([k, v, id, l]) => <div key={k} className="flex min-h-11 items-center gap-3"><dt className="flex-1 text-soft">{k}</dt><dd className="flex min-w-0 items-center gap-3 text-right font-bold text-navy"><span className="min-w-0 [overflow-wrap:anywhere]">{v}</span>{id ? <button type="button" aria-label={`Cambiar ${l}`} onClick={() => (id === "datos" ? go(2) : change(id))} className="-mr-2 h-11 w-20 shrink-0 rounded-xl text-sm font-bold text-sport hover:bg-mist">Cambiar</button> : <span className="-mr-2 w-20 shrink-0" />}</dd></div>)}</dl>
          <div className="border-t bg-mist px-5 py-4 sm:px-7">{my ? <p className="flex items-center justify-between font-bold text-navy"><span>Incluida en tu plan</span><span className="text-3xl font-extrabold">{clp(0)}</span></p> : <><dl className="space-y-2 text-[15px]"><div className="flex justify-between gap-3"><dt className="text-soft">Subtotal ({people} × {clp(q.unit)})</dt><dd className="font-bold text-navy">{clp(q.subtotal)}</dd></div>{q.discounts.map((d, i) => <div key={i} className="flex justify-between gap-3 font-bold text-ok"><dt>{d.description}</dt><dd className="shrink-0">−{clp(d.amount)}</dd></div>)}{q.gift > 0 && <div className="flex justify-between font-bold text-ok"><dt>Gift card</dt><dd>−{clp(q.gift)}</dd></div>}</dl><p className="mt-3 flex items-baseline justify-between border-t border-[#D3DDE6] pt-3"><span className="font-bold text-navy">Total</span><strong className="text-3xl font-extrabold tracking-tight text-navy">{clp(total)}</strong></p></>}</div></Card>
        <div className="space-y-4">
        {dropped && <Alert tone="orange">La promoción ya alcanzó su límite de usos para tu correo. Actualizamos el total.</Alert>}
        {!my && <Card className="rounded-3xl px-5 py-2 sm:px-7"><details open={codesOpen} onToggle={(e) => setCodesOpen(e.currentTarget.open)}><summary className="flex min-h-11 items-center font-bold text-sport">Tengo un cupón o una gift card</summary><div className="mb-3 mt-2 grid gap-3 sm:grid-cols-2"><CodeBox label="Cupón" value={coupon} set={setCoupon} applied={codes.coupon} apply={() => setCodes({ ...codes, coupon })} clear={() => { setCoupon(""); setCodes({ ...codes, coupon: "" }); }} /><CodeBox label="Gift card" value={gift} set={setGift} applied={codes.gift_card} apply={() => setCodes({ ...codes, gift_card: gift })} clear={() => { setGift(""); setCodes({ ...codes, gift_card: "" }); }} /></div></details></Card>}
        {!my && total > 0 ? <PayChoice value={pay} onChange={setPay} options={settings.onsite_pay ? ["transferencia", "presencial"] : ["transferencia"]} hold={settings.hold_minutes ?? 15} people={people} until={holdUntil(slot.start, Number(settings.onsite_grace_minutes ?? 15))} />
          : <Card className="flex gap-4 rounded-3xl p-5 sm:px-7">{my ? <><CalendarCheck2 className="mt-0.5 size-6 shrink-0 text-sport" /><p className="text-[15px] text-soft">Al confirmar liberamos tu cupo {from && !from.suspended ? `del ${fmtLong(from.date)} a las ${from.start}` : "anterior"} y reservamos el nuevo. Usas el mismo código QR de tu plan.</p></> : <><CalendarCheck2 className="mt-0.5 size-6 shrink-0 text-sport" /><p className="text-[15px] text-soft">No tienes nada que pagar: tu reserva quedará confirmada al instante.</p></>}</Card>}
        <p className="px-1 text-sm text-soft">{settings.cancellation_policy ?? "Para cambios o cancelaciones, contacta al equipo por WhatsApp."}</p>
        {(err || qErr) && <Alert tone="red">{err ?? qErr}{/WhatsApp/.test(err ?? "") && <> <a className="font-extrabold underline" href={ask} target="_blank" rel="noopener">Abrir WhatsApp</a></>}</Alert>}</div></div></div>}
    </div>}

    {!(step === 1 && blocked) && <div data-barra className="fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-14px_34px_-18px_rgb(6_43_73/.4)] backdrop-blur"><div className="wrap flex items-center gap-3 py-3 sm:gap-6">
      <div className="min-w-0 shrink-0"><p className="text-[13px] font-semibold text-soft sm:text-sm">{my ? "Con tu plan" : peopleText(people)} · {hoursText(block)}</p><p className="flex items-baseline gap-1.5 whitespace-nowrap text-navy"><span className="text-sm font-bold">Total</span><strong className="text-[1.4rem] font-extrabold leading-tight tracking-tight sm:text-2xl" data-total aria-live="polite">{clp(total)}</strong>{!my && q.total < q.subtotal && <s className="hidden text-sm font-semibold text-soft min-[400px]:inline">{clp(q.subtotal)}</s>}</p></div>
      {ready && slot && <p className="hidden min-w-0 border-l pl-6 text-[15px] font-bold text-navy first-letter:uppercase md:block">{fmtLong(slot.date)}<span className="block text-soft">{slot.start} a {slot.end}</span></p>}
      <Button type="button" size="lg" variant={step === 1 && !ready ? "outline" : "primary"} className="ml-auto min-w-0 px-5 max-sm:flex-1 max-sm:px-3 sm:min-w-56" disabled={next.off} loading={busy} onClick={next.run}>{next.label}{!busy && (step > 1 || ready) && <ArrowRight className="max-[359px]:hidden" />}</Button></div></div>}
    <Dialog open={!!wait} onOpenChange={(o) => !o && setWait(null)} title="Lista de espera" description={wait ? `${Up(fmtLong(wait.date))}, ${wait.start}. Te avisaremos por correo si se libera un cupo.` : ""}>{wait && <SmartForm schema={waitlistSchema} submit="Avisarme" action={joinWaitlist} defaults={{ session: wait.full, name: me?.full_name ?? "", email: me?.email ?? "", phone: me?.phone ?? "", people }} fields={[{ name: "name", label: "Nombre", autoComplete: "name" }, { name: "email", label: "Correo", type: "email", autoComplete: "email" }, { name: "people", label: "Personas", type: "number", min: 1, max: 10 }]} />}</Dialog></div>;
}

const Brief = ({ slot, n, onChange }: { slot: SwimSlot; n: number; onChange: () => void }) => <div className="mt-4 flex items-center gap-3 rounded-2xl border border-[#BFE7F2] bg-foam py-2 pl-4 pr-2"><CalendarCheck2 className="size-5 shrink-0 text-sport" /><p className="min-w-0 flex-1 text-[15px] font-bold leading-snug text-navy">{Up(fmtShort(slot.date))}, {slot.start} a {slot.end}<span className="block text-sm font-medium text-soft">{peopleText(n)}</span></p><button type="button" onClick={onChange} className="h-11 shrink-0 rounded-xl px-3 text-sm font-bold text-sport-dark hover:bg-white">Cambiar</button></div>;

/** Planes mensuales públicos, con los precios vigentes. */
function Monthly({ plans }: { plans: Plan[] }) {
  const list = ["NL-2X", "NL-3X", "NL-PRO"].map((c) => plans.find((p) => p.code === c)).filter((p): p is Plan => !!p); if (!list.length) return null;
  return <section aria-labelledby="t-mensual" className="overflow-hidden rounded-3xl bg-navy p-5 text-white shadow-card sm:p-8"><div className="grid gap-6 lg:grid-cols-[1fr_1.5fr] lg:items-center"><div><Waves className="size-8 text-aqua" strokeWidth={1.7} /><h2 id="t-mensual" className="mt-3 text-[1.45rem] font-extrabold leading-tight text-white sm:text-3xl">¿Nadas con frecuencia? Ahorra con nuestros planes mensuales.</h2><Button asChild variant="aqua" size="lg" className="mt-5 max-lg:hidden"><Link href="/planes#nado-libre">Conocer planes mensuales</Link></Button></div>
    <ul className="grid gap-2.5 sm:grid-cols-3 sm:gap-3">{list.map((p) => <li key={p.id}><Link href={`/reservar?actividad=nado-libre&plan=${p.code}`} className={cn("flex h-full items-center justify-between gap-3 rounded-2xl border p-4 transition sm:flex-col sm:items-start", p.code === "NL-PRO" ? "border-aqua bg-white/12 hover:bg-white/20" : "border-white/20 bg-white/6 hover:bg-white/14")}><span><strong className="block leading-snug">{p.name}</strong><span className="mt-0.5 block text-[13px] text-white/75">{p.description}</span></span><span className="shrink-0 text-right sm:text-left"><span className="text-2xl font-extrabold tracking-tight">{clp(p.price)}</span><span className="block text-[13px] text-white/75">al mes</span></span></Link></li>)}</ul>
    <Button asChild variant="aqua" size="lg" className="lg:hidden"><Link href="/planes#nado-libre">Conocer planes mensuales</Link></Button></div></section>;
}
