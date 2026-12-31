import { hm } from "./utils";
import type { Plan, SlotState } from "./types";

/** Reserva de nado libre: tipos y reglas de presentación. Precios, descuentos y cupos siempre los decide la base de datos. */
export const SWIM = "nado-libre";
export type Hours = 1 | 2;
export type SwimState = SlotState | "sin_bloque" | "sin_habilitar";
export type SwimRow = { session_id: string; date: string; start_time: string; end_time: string; remaining: number; state: SwimState; second_id: string | null; second_start: string | null; second_end: string | null; remaining_2: number; state_2: SwimState };
export type SwimSlot = { id: string; date: string; start: string; end: string; /** Término del primer bloque e inicio del segundo, en el pase de 2 horas. */ pause: [string, string] | null; remaining: number; state: SwimState; /** Bloque que está completo, para la lista de espera. */ full: string | null };
export type GroupPromo = { id: string; name: string; description: string | null; group_size: number; min_people: number; max_free_people: number | null; plan_ids: string[] | null; ends_on: string | null };
export type SwimPlan = { id: string; token: string; plan: string; participant: string; weekdays: number[]; blocks: Hours; starts_on: string; ends_on: string; hours: number | null; total: number; attended: number; sessions: { date: string; start: string; end: string; suspended: boolean; usable: boolean }[] };

export function toSlot(r: SwimRow, hours: Hours): SwimSlot {
  const two = hours === 2 && !!r.second_id;
  return { id: r.session_id, date: r.date, start: hm(r.start_time), end: hm(two ? r.second_end : r.end_time), pause: two ? [hm(r.end_time), hm(r.second_start)] : null, remaining: hours === 2 ? r.remaining_2 : r.remaining, state: hours === 2 ? r.state_2 : r.state, full: r.remaining === 0 ? r.session_id : two && r.remaining_2 === 0 ? r.second_id : null };
}
export type Look = "disponible" | "ultimos" | "completo" | "insuficiente" | "cerrado";
/** Estado de un horario para el grupo que está reservando. */
export const lookOf = (s: SwimSlot, people: number): Look => (s.state === "agotado" ? "completo" : s.state !== "disponible" && s.state !== "ultimos" ? "cerrado" : s.remaining < people ? "insuficiente" : s.state);
export const canPick = (s: SwimSlot, people: number) => ["disponible", "ultimos"].includes(lookOf(s, people));

export const PERIODS = [["Mañana", "00:00", "12:00"], ["Mediodía", "12:00", "15:00"], ["Tarde", "15:00", "24:00"]] as const;
export const inPeriod = (s: SwimSlot, p: (typeof PERIODS)[number]) => s.start >= p[1] && s.start < p[2];

/** Entradas gratis de una promoción de grupo, con la misma fórmula que aplica el servidor. */
export const freeSpots = (p: GroupPromo, planId: string, people: number) => ((p.plan_ids && !p.plan_ids.includes(planId)) || people < p.min_people ? 0 : Math.min(Math.floor(people / p.group_size), p.max_free_people ?? people));
export const bestPromo = (l: GroupPromo[], planId: string, people: number) => l.map((p) => ({ p, free: freeSpots(p, planId, people) })).filter((x) => x.free > 0).sort((a, b) => b.free - a.free)[0] ?? null;

export const perHour = (p: Plan) => Math.round(p.price / p.blocks_per_day);
/** Porcentaje de ahorro de `p` frente a comprar las mismas horas con el pase de 1 hora. */
export const saving = (p: Plan, one?: Plan) => (one && p.blocks_per_day > 1 ? Math.max(0, Math.round((1 - p.price / (one.price * p.blocks_per_day)) * 100)) : 0);
export const hoursText = (h: number) => (h === 1 ? "1 hora" : `${h} horas`);
export const peopleText = (n: number) => (n === 1 ? "1 persona" : `${n} personas`);
/** Los dos pases que se reservan aquí: 1 hora y 2 horas continuas. */
export const passes = (plans: Plan[], activityId: string) => { const l = plans.filter((p) => p.activity_id === activityId && p.kind === "pase" && !p.convenio_only); return { one: l.find((p) => p.blocks_per_day === 1), two: l.find((p) => p.blocks_per_day === 2) }; };
