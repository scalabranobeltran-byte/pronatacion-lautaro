"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { addDays, cn, fmtLong, fmtMonth, fmtShort, hm, isoDow, toDate, todayCL } from "@/lib/utils";
import type { Slot, SlotState } from "@/lib/types";

export const STATE: Record<SlotState, { label: string; dot: string; box: string; text: string }> = {
  disponible: { label: "Disponible", dot: "bg-[#1FA97A]", box: "border-[#A9DEC9] bg-ok-bg hover:border-ok", text: "text-ok" },
  ultimos: { label: "Últimos cupos", dot: "bg-[#F08A24]", box: "border-[#F6CFA5] bg-warn-bg hover:border-warn", text: "text-warn" },
  agotado: { label: "Agotado", dot: "bg-[#DC3545]", box: "border-[#F3BFC3] bg-bad-bg", text: "text-bad" },
  cerrado: { label: "Cerrado", dot: "bg-[#A7B3BF]", box: "border-line bg-off-bg", text: "text-off" },
  sin_configurar: { label: "Por habilitar", dot: "bg-[#A7B3BF]", box: "border-line bg-off-bg", text: "text-off" },
};
const rank: SlotState[] = ["disponible", "ultimos", "agotado", "cerrado", "sin_configurar"];

/** Disponibilidad en vivo: Realtime avisa de cada cambio; un sondeo de respaldo cubre retenciones que vencen o cortes de conexión. */
export function useLive<T>(fn: string, args: Record<string, unknown>, activityId: string | undefined, name: string) {
  const [slots, setSlots] = useState<T[] | null>(null); const [error, setError] = useState(false); const seq = useRef(0), key = JSON.stringify(args);
  const load = useCallback(async () => {
    if (!activityId) return; const n = ++seq.current;
    const { data, error } = await createClient().rpc(fn, JSON.parse(key));
    if (n !== seq.current) return; setError(!!error); if (!error) setSlots(data as T[]);
  }, [activityId, fn, key]);
  useEffect(() => {
    setSlots(null); load(); if (!activityId) return;
    const sb = createClient(); let t: ReturnType<typeof setTimeout>;
    const ch = sb.channel(name).on("postgres_changes", { event: "*", schema: "public", table: "sessions", filter: `activity_id=eq.${activityId}` }, () => { clearTimeout(t); t = setTimeout(load, 250); }).subscribe();
    const poll = setInterval(() => document.visibilityState === "visible" && load(), 30000);
    const vis = () => document.visibilityState === "visible" && load(); document.addEventListener("visibilitychange", vis);
    return () => { clearTimeout(t); clearInterval(poll); document.removeEventListener("visibilitychange", vis); sb.removeChannel(ch); };
  }, [load, activityId, name]);
  return { slots, error, reload: load };
}
export const useAvailability = (activityId: string | undefined, from: string, to: string) => useLive<Slot>("get_availability", { p_from: from, p_to: to, p_activity: activityId }, activityId, `cupos-${activityId}-${from}`);

/** El calendario muestra hasta seis semanas seguidas desde la semana de `min`, sin cortar en el fin de mes. */
const PAGE = 42;
/** Lunes de la página que contiene `d` (o de la primera página). */
export const pageStart = (min: string, d?: string | null) => {
  const base = addDays(min, 1 - isoDow(min)); if (!d || d < min) return base;
  return addDays(base, Math.floor((toDate(d).getTime() - toDate(base).getTime()) / 864e5 / PAGE) * PAGE);
};
/** Último día a consultar: una semana extra para resolver los horarios de fin de semana de los planes de lunes a domingo. */
export const pageEnd = (start: string) => addDays(start, PAGE + 6);
const rangeTitle = (a: string, b: string) => {
  const [m1, y1] = fmtMonth(a).split(" de "), [m2, y2] = fmtMonth(b).split(" de ");
  return y1 !== y2 ? `${m1} ${y1} – ${m2} ${y2}` : m1 !== m2 ? `${m1} – ${m2} ${y2}` : `${m1} ${y1}`;
};

export function Calendar({ start, setStart, value, onChange, slots, min, max, allowed }: { start: string; setStart: (d: string) => void; value: string | null; onChange: (d: string) => void; slots: Slot[] | null; min: string; max: string; allowed: (d: string) => boolean }) {
  const all = Array.from({ length: PAGE }, (_, i) => addDays(start, i)), inRange = all.filter((d) => d >= min && d <= max);
  const days = all.filter((_, i) => all[i - (i % 7)] <= max); // sin semanas vacías al final
  const best = new Map<string, SlotState>(); slots?.forEach((s) => { const b = best.get(s.date); if (!b || rank.indexOf(s.state) < rank.indexOf(b)) best.set(s.date, s.state); });
  const prev = start > min, next = addDays(start, PAGE) <= max, nav = "grid size-11 place-items-center rounded-xl border hover:bg-mist disabled:opacity-30";
  return (
    <div><div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-lg font-extrabold first-letter:uppercase" aria-live="polite">{rangeTitle(inRange[0] ?? min, inRange.at(-1) ?? min)}</h3>{(prev || next) && <span className="flex gap-2"><button type="button" className={nav} onClick={() => setStart(addDays(start, -PAGE))} disabled={!prev} aria-label="Fechas anteriores"><ChevronLeft /></button><button type="button" className={nav} onClick={() => setStart(addDays(start, PAGE))} disabled={!next} aria-label="Fechas siguientes"><ChevronRight /></button></span>}</div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-soft">{["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <span key={i} className="py-1.5">{d}</span>)}</div>
      <div className={cn("grid grid-cols-7 gap-1 transition-opacity", !slots && "opacity-50")}>{days.map((d) => {
        if (d < min || d > max) return <span key={d} />;
        const st = best.get(d), off = !allowed(d) || !st || st === "cerrado" || st === "sin_configurar", on = d === value, mark = d.endsWith("-01") || d === inRange[0];
        return <button type="button" key={d} disabled={off} aria-pressed={on} aria-label={`${fmtLong(d)}, ${st ? STATE[st].label : "Sin sesiones"}`} onClick={() => onChange(d)} className={cn("relative grid aspect-square max-h-14 w-full place-items-center rounded-xl text-[15px] font-bold transition", off ? "font-medium text-[#8595A5]" : "bg-mist text-navy hover:bg-[#E1EEF6]", on && "bg-navy text-white hover:bg-navy", d === todayCL() && !on && "ring-2 ring-inset ring-sport/40")}>{mark && <span className={cn("absolute inset-x-0 top-0.5 text-[10px] font-bold leading-3 sm:top-1", on ? "text-aqua" : off ? "" : "text-sport")}>{fmtShort(d).split(" ").pop()}</span>}<span className={cn(mark && "translate-y-1")}>{+d.slice(8)}</span>{!off && st && <span className={cn("absolute bottom-1 size-1.5 rounded-full sm:bottom-1.5", STATE[st].dot)} />}</button>; })}</div>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-semibold text-soft">{(["disponible", "ultimos", "agotado", "cerrado"] as const).map((s) => <li key={s} className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-full", STATE[s].dot)} />{STATE[s].label}</li>)}</ul></div>
  );
}

export function SlotGrid({ slots, value, onChange, people = 1, onWait, name }: { slots: Slot[]; value: string | null; onChange: (t: string) => void; people?: number; onWait?: (s: Slot) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className="grid grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] gap-2.5">{slots.map((s) => {
      const c = STATE[s.state], t = hm(s.start_time), on = t === value, ok = (s.state === "disponible" || s.state === "ultimos") && s.remaining >= people;
      const note = s.state === "disponible" || s.state === "ultimos" ? `${s.remaining} ${s.remaining === 1 ? "cupo" : "cupos"}` : c.label;
      return <div key={s.session_id} className={cn("rounded-2xl border-2 text-left transition", on ? "border-navy bg-navy" : c.box, !ok && "opacity-80")}>
        <button type="button" role="radio" aria-checked={on} disabled={!ok} onClick={() => onChange(t)} className="block w-full px-3.5 py-3 text-left"><span className={cn("block whitespace-nowrap text-[15px] font-extrabold", on ? "text-white" : ok ? "text-navy" : "text-soft")}>{t} – {hm(s.end_time)}</span><span className={cn("mt-0.5 flex items-center gap-1.5 text-[13px] font-bold", on ? "text-aqua" : c.text)}><span className={cn("size-2 rounded-full", c.dot)} />{note}</span></button>
        {s.state === "agotado" && onWait && <button type="button" onClick={() => onWait(s)} className="w-full border-t border-[#F3BFC3] px-3.5 py-2.5 text-left text-[13px] font-bold text-bad hover:underline">Avisarme si se libera</button>}</div>; })}</div>
  );
}
