"use client";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Gift, Minus, Sunset, Plus, Sun, Sunrise, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Dialog } from "@/components/ui";
import { canPick, inPeriod, lookOf, perHour, PERIODS, saving, type Hours, type Look, type SwimSlot } from "@/lib/swim";
import { addDays, clp, cn, DOW, fmtLong, fmtMonth, isoDow, todayCL } from "@/lib/utils";
import type { Plan, Slot, SlotState } from "@/lib/types";
import { Calendar, pageStart } from "../calendar";

export const Title = ({ id, children, side }: { id: string; children: React.ReactNode; side?: React.ReactNode }) => <div className="mb-3 flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1"><h2 id={id} className="text-lg font-extrabold sm:text-xl">{children}</h2>{side}</div>;
const Tick = ({ on }: { on: boolean }) => <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 transition duration-200 sm:size-7", on ? "scale-100 border-aqua bg-aqua text-navy" : "scale-95 border-[#C6D2DD] bg-white text-transparent")}><Check className="size-3.5 sm:size-4" strokeWidth={3.5} /></span>;

/** Dos tarjetas, siempre una junto a la otra. El ahorro y el valor por hora salen de los precios vigentes. */
export function DurationCards({ one, two, value, onChange, soon }: { one: Plan; two?: Plan; value: Hours; onChange: (h: Hours) => void; soon: boolean }) {
  const off = saving(two ?? one, one);
  return <div role="radiogroup" aria-labelledby="t-duracion" className="grid grid-cols-2 gap-3 sm:gap-4">{([[1, one], [2, two]] as [Hours, Plan | undefined][]).map(([h, p]) => {
    if (!p) return null; const on = value === h, best = h === 2 && perHour(p) < perHour(one);
    return <button key={h} type="button" role="radio" aria-checked={on} onClick={() => onChange(h)} className={cn("relative flex flex-col rounded-3xl border-2 bg-white p-4 text-left shadow-card transition duration-200 hover:border-aqua sm:p-5", on ? "border-aqua bg-foam shadow-[0_14px_30px_-16px_rgb(0_180_216/.9)]" : "border-line")}>
      <span className="flex items-start justify-between gap-2"><span className="text-[15px] font-extrabold uppercase tracking-wide text-navy sm:text-lg">{h === 1 ? "1 hora" : "2 horas"}</span><Tick on={on} /></span>
      <span className="mt-2 block text-[1.75rem] font-extrabold leading-none tracking-tight text-navy sm:text-4xl">{clp(p.price)}</span><span className="mt-1 block text-sm text-soft">por persona</span>
      <span className="mt-3 block border-t border-[#CFE0EA] pt-2.5 text-sm font-bold text-navy sm:text-[15px]">{clp(perHour(p))} por hora</span>
      {best ? <span className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-extrabold uppercase leading-none tracking-wide sm:text-xs"><span className="rounded-full bg-navy px-2.5 py-1.5 text-white">Mejor precio</span>{off > 0 && <span className="rounded-full bg-sun px-2.5 py-1.5 text-navy">Ahorra {off}%</span>}</span> : null}
      {h === 2 && soon && <span className="mt-2 text-[13px] font-bold text-warn">Se reserva por WhatsApp</span>}
    </button>; })}</div>;
}

export function PeopleStepper({ value, max, unit, total, onChange, wide }: { value: number; max: number; unit: number; total: number; onChange: (n: number) => void; /** Sin aviso de promoción, en escritorio ocupa el alto de las tarjetas y muestra el cálculo. */ wide: boolean }) {
  const b = "grid size-12 place-items-center rounded-2xl border-2 border-line bg-white text-navy transition hover:border-aqua active:scale-95 disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-5";
  return <div className={cn("rounded-3xl border bg-white shadow-card", wide && "lg:flex lg:flex-1 lg:flex-col")}><div className="flex items-center justify-between gap-3 p-3 pl-4 sm:p-4 sm:pl-5"><span className="flex min-w-0 items-center gap-3"><Users className="size-6 shrink-0 text-sport max-[359px]:hidden" /><span className="min-w-0"><strong id="t-personas" className="block text-[17px] text-navy">Personas</strong><span className="block text-[13px] text-soft">{value >= max ? `Máximo ${max} por reserva` : `${clp(unit)} cada una`}</span></span></span>
    <span role="group" aria-labelledby="t-personas" className="flex shrink-0 items-center gap-1.5"><button type="button" className={b} aria-label="Quitar persona" disabled={value <= 1} onClick={() => onChange(value - 1)}><Minus /></button><output aria-live="polite" className="w-10 text-center text-2xl font-extrabold tabular-nums text-navy">{value}</output><button type="button" className={b} aria-label="Agregar persona" disabled={value >= max} onClick={() => onChange(value + 1)}><Plus /></button></span></div>
    {wide && <dl className="mt-auto hidden border-t px-5 py-4 lg:block"><div className="flex items-baseline justify-between gap-3"><dt className="text-soft">{value} × {clp(unit)}</dt><dd className="text-2xl font-extrabold tracking-tight text-navy">{clp(total)}</dd></div></dl>}</div>;
}

/** Solo aparece con una promoción de grupo que administración haya activado. `applied` = descuento que ya calculó el servidor. */
export function PromoNote({ invite, people, applied, subtotal, onAdd }: { invite: boolean; people: number; applied: { free: number; amount: number } | null; subtotal: number; onAdd: () => void }) {
  if (applied) return <div role="status" className="rise flex items-start gap-3.5 rounded-3xl border-2 border-[#A9DEC9] bg-ok-bg p-4 sm:p-5"><Gift className="mt-0.5 size-6 shrink-0 text-ok" /><div className="min-w-0 flex-1"><p className="font-extrabold text-navy">¡Excelente! {applied.free === 1 ? "Tienes una entrada gratis." : `Tienes ${applied.free} entradas gratis.`}</p>
    <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-ink">{[[`${people} personas`, clp(subtotal)], ["Descuento", `−${clp(applied.amount)}`], ["Total", clp(subtotal - applied.amount)]].map(([k, v]) => <div key={k} className="flex gap-1.5"><dt>{k}:</dt><dd className="font-extrabold">{v}</dd></div>)}</dl></div></div>;
  if (!invite) return null;
  return <div role="status" className="rise flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-3xl border-2 border-sun bg-sun-bg p-4 sm:p-5"><Gift className="size-6 shrink-0 text-navy" /><p className="min-w-40 flex-1 font-extrabold leading-snug text-navy">¡Invita a una persona más sin costo adicional!</p><Button type="button" variant="navy" size="sm" onClick={onAdd}><Plus />Agregar</Button></div>;
}

export type DayInfo = { state: "ok" | "completo" | "cerrado" | "fuera"; holiday?: string };
const dayText = { ok: "Disponible", completo: "Completo", cerrado: "Cerrado", fuera: "No incluido en tu plan" };
export function DateStrip({ title, min, max, value, info, onChange }: { title: React.ReactNode; min: string; max: string; value: string | null; info: (d: string) => DayInfo | null; onChange: (d: string) => void }) {
  const box = useRef<HTMLDivElement>(null); const [open, setOpen] = useState(false); const [page, setPage] = useState(() => pageStart(min, value)); const [edge, setEdge] = useState({ a: true, z: false });
  const days: string[] = []; for (let d = min; d <= max; d = addDays(d, 1)) days.push(d);
  const today = todayCL(), tomorrow = addDays(today, 1), ok = (d: string) => info(d)?.state === "ok", opens = (d: string) => ["ok", "completo"].includes(info(d)?.state ?? ""), soon = days.find((d) => d > tomorrow && ok(d));
  const show = (d: string) => { const el = box.current?.querySelector<HTMLElement>(`[data-dia="${d}"]`), b = box.current; if (el && b) b.scrollTo({ left: el.offsetLeft - (b.clientWidth - el.clientWidth) / 2, behavior: "smooth" }); };
  useEffect(() => { if (value) show(value); }, [value]);
  const move = (k: number) => box.current?.scrollBy({ left: k * box.current.clientWidth * 0.8, behavior: "smooth" });
  const pick = (d: string) => { onChange(d); show(d); };
  const quick = (label: string, d: string | undefined, on: boolean) => <button key={label} type="button" aria-pressed={on} disabled={!d || !opens(d)} onClick={() => d && pick(d)} className={cn("h-11 shrink-0 whitespace-nowrap rounded-full border px-3 text-[13px] font-bold transition disabled:border-transparent disabled:bg-off-bg disabled:text-off sm:px-5 sm:text-sm", on ? "border-navy bg-navy text-white" : "bg-white text-navy hover:border-aqua")}>{label}</button>;
  const state = (d: string): SlotState => ({ ok: "disponible", completo: "agotado", cerrado: "cerrado", fuera: "cerrado" } as const)[info(d)?.state ?? "cerrado"];
  const arrow = "absolute top-[2.7rem] z-10 hidden size-11 -translate-y-1/2 place-items-center rounded-full border bg-white text-navy shadow-lift disabled:hidden lg:grid";
  return <div>
    <div className="lg:mb-3 lg:flex lg:items-center lg:justify-between lg:gap-4 lg:[&_h2]:mb-0">{title}<div className="no-bar -mx-5 flex gap-1.5 overflow-x-auto px-5 pb-3 sm:mx-0 sm:gap-2 sm:px-0 lg:pb-0">{days[0] === today && quick("Hoy", today, value === today)}{days.includes(tomorrow) && quick("Mañana", tomorrow, value === tomorrow)}{quick("Próximos días", soon, !!value && value > tomorrow)}
      <button type="button" onClick={() => { setPage(pageStart(min, value)); setOpen(true); }} className="inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border bg-white px-3 text-[13px] font-bold text-sport transition hover:border-aqua sm:px-5 sm:text-sm"><CalendarDays className="size-4 max-[429px]:hidden" /><span className="max-[429px]:hidden">Seleccionar otra fecha</span><span className="min-[430px]:hidden" aria-hidden>Otra fecha</span><span className="sr-only min-[430px]:hidden">Seleccionar otra fecha</span></button></div></div>
    <div className="relative"><button type="button" tabIndex={-1} aria-hidden disabled={edge.a} onClick={() => move(-1)} className={cn(arrow, "-left-4")}><ChevronLeft /></button><button type="button" tabIndex={-1} aria-hidden disabled={edge.z} onClick={() => move(1)} className={cn(arrow, "-right-4")}><ChevronRight /></button>
      <div ref={box} onScroll={(e) => { const b = e.currentTarget, a = b.scrollLeft < 8, z = b.scrollLeft + b.clientWidth > b.scrollWidth - 8; if (a !== edge.a || z !== edge.z) setEdge({ a, z }); }} role="group" aria-label="Días para reservar" className="no-bar relative -mx-5 -mb-4 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pb-5 sm:mx-0 sm:px-0">{days.map((d, i) => {
        const x = info(d), can = opens(d), full = x?.state === "completo", on = d === value;
        return <button key={d} type="button" data-dia={d} aria-pressed={on} disabled={!can} onClick={() => pick(d)} aria-label={`${fmtLong(d)}, ${x ? dayText[x.state] : "Consultando"}${x?.holiday ? `, ${x.holiday}` : ""}`} className={cn("flex h-[5.4rem] w-[4.1rem] shrink-0 snap-start flex-col items-center justify-center rounded-2xl border-2 transition duration-200", on ? "border-aqua bg-aqua text-navy shadow-[0_12px_24px_-12px_rgb(0_180_216/1)]" : full ? "border-transparent bg-off-bg text-off hover:border-aqua" : can ? "border-line bg-white text-navy hover:border-aqua" : "border-transparent bg-off-bg text-off")}>
          <span className="text-[13px] font-bold">{d === today ? "Hoy" : DOW[isoDow(d)]}</span><span className="text-2xl font-extrabold leading-tight tabular-nums">{+d.slice(8)}</span>
          <span className={cn("text-[11px] font-bold leading-tight", !on && can && !full && "text-soft")}>{!x ? "…" : x.state === "completo" ? "Completo" : x.state === "cerrado" ? "Cerrado" : x.holiday ? "Festivo" : i === 0 || d.endsWith("-01") || on ? fmtMonth(d).slice(0, 3) : "\u00a0"}</span></button>; })}</div></div>
    <Dialog open={open} onOpenChange={setOpen} title="Selecciona otra fecha" description={`Puedes reservar hasta el ${fmtLong(max)}.`}><Calendar start={page} setStart={setPage} value={value} min={min} max={max} allowed={(d) => info(d)?.state !== "fuera"} onChange={(d) => { if (!opens(d)) return; setOpen(false); setTimeout(() => pick(d), 60); }} slots={days.map((d) => ({ date: d, state: state(d) }) as Slot)} /></Dialog></div>;
}

const LOOK: Record<Look, { label: string; box: string; text: string; dot: string }> = {
  disponible: { label: "Disponible", box: "border-[#A9DEC9] bg-ok-bg hover:border-ok", text: "text-ok", dot: "bg-[#1FA97A]" },
  ultimos: { label: "Últimos cupos", box: "border-[#F6CFA5] bg-warn-bg hover:border-warn", text: "text-warn", dot: "bg-[#F08A24]" },
  completo: { label: "Completo", box: "border-transparent bg-off-bg", text: "text-off", dot: "bg-[#98A4B0]" },
  insuficiente: { label: "No alcanzan", box: "border-transparent bg-off-bg", text: "text-off", dot: "bg-[#98A4B0]" },
  cerrado: { label: "Cerrado", box: "border-transparent bg-off-bg", text: "text-off", dot: "bg-[#98A4B0]" },
};
const ICON = { Mañana: Sunrise, Mediodía: Sun, Tarde: Sunset };
export function SlotPicker({ slots, people, value, onChange, onWait }: { slots: SwimSlot[] | null; people: number; value: string | null; onChange: (t: string) => void; onWait?: (s: SwimSlot) => void }) {
  if (!slots) return <div className="grid gap-6 lg:grid-cols-3" aria-busy="true"><span className="sr-only" role="status">Consultando cupos…</span>{PERIODS.map(([p]) => <div key={p} aria-hidden><span className="mb-3 block h-5 w-24 animate-pulse rounded-full bg-[#E1E8EE]" /><div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <span key={i} className="h-[6.6rem] animate-pulse rounded-2xl bg-[#E9EEF3]" />)}</div></div>)}</div>;
  return <div role="radiogroup" aria-label="Horario" className="grid gap-6 lg:grid-cols-3 lg:gap-7">{PERIODS.map((p) => {
    const list = slots.filter((s) => inPeriod(s, p)), I = ICON[p[0]]; if (!list.length) return null;
    return <div key={p[0]} role="group" aria-label={p[0]}><h3 className="mb-2.5 flex items-center gap-2 font-extrabold"><I className="size-5 text-sport" />{p[0]}</h3><div className="grid grid-cols-3 gap-2">{list.map((s) => {
      const k = lookOf(s, people), c = LOOK[k], can = canPick(s, people), on = can && s.start === value, n = `${s.remaining} ${s.remaining === 1 ? "cupo" : "cupos"}`;
      return <div key={s.id} className={cn("relative rounded-2xl border-2 text-center transition duration-200", on ? "border-aqua bg-aqua shadow-[0_12px_24px_-12px_rgb(0_180_216/1)]" : c.box)}>
        <button type="button" role="radio" aria-checked={on} disabled={!can} onClick={() => onChange(s.start)} aria-label={`${s.start} a ${s.end}, ${k === "completo" || k === "cerrado" ? "" : `${n}, `}${on ? "Seleccionado" : c.label}`} className={cn("flex min-h-[6.6rem] w-full flex-col items-center justify-center rounded-2xl px-1 py-2.5", k === "completo" && onWait && s.full && "min-h-[4.2rem] pb-0")}>
          {on && <span className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-navy text-white ring-2 ring-white"><Check className="size-3.5" strokeWidth={3.5} /></span>}
          <span className={cn("text-xl font-extrabold leading-none tabular-nums", can ? "text-navy" : "text-off")}>{s.start}</span><span className={cn("mt-1 text-[13px] font-semibold leading-none tabular-nums", on ? "text-navy" : can ? "text-ink" : "text-off")}>a {s.end}</span>
          {k !== "completo" && k !== "cerrado" && <span className={cn("mt-2 text-[13px] font-extrabold leading-tight", on ? "text-navy" : c.text)}>{n}</span>}
          <span className={cn("flex items-center gap-1 whitespace-nowrap text-[11px] font-bold leading-tight min-[380px]:text-xs", on ? "text-navy" : c.text, (k === "completo" || k === "cerrado") && "mt-2")}>{!on && <span className={cn("size-1.5 shrink-0 rounded-full max-[379px]:hidden", c.dot)} />}{on ? "Seleccionado" : c.label}</span></button>
        {k === "completo" && onWait && s.full && <button type="button" onClick={() => onWait(s)} aria-label={`Avisarme si se libera un cupo a las ${s.start}`} className="flex h-[2.4rem] w-full items-center justify-center text-[13px] font-bold text-sport-dark underline underline-offset-2">Avisarme</button>}</div>; })}</div></div>; })}</div>;
}
