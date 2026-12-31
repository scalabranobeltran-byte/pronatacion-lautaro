import type { Activity, Plan, Row, Schedule, SlotState } from "./types";
/** Cursos de temporada. Nombre, fechas y estado se editan en Administración → Cursos de verano. */
export type Season = { active: boolean; name: string; starts_on: string | null; ends_on: string | null };
/** Resultado de season_availability: primera fecha desde la que todas las clases del plan tienen cupo. */
export type SeasonSlot = { activity_id: string; plan_id: string; start_time: string; end_time: string; next_start: string | null; remaining: number; state: Extract<SlotState, "disponible" | "ultimos" | "agotado" | "sin_configurar"> };
export type SeasonCourse = { activity: Activity; plans: Plan[]; schedules: Schedule[]; slots: SeasonSlot[] };
export type SeasonData = Season & { courses: SeasonCourse[] };

export function toSeason(v: unknown): Season {
  const s = (v && typeof v === "object" ? v : {}) as Row, day = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
  const a = day(s.starts_on), b = day(s.ends_on);
  return { active: s.active === true, name: typeof s.name === "string" && s.name ? s.name : "Verano", starts_on: a && b ? a : null, ends_on: a && b ? b : null };
}
export const classesOf = (p: Pick<Plan, "classes_count">) => p.classes_count ?? 1;
export const perClass = (p: Pick<Plan, "price" | "classes_count">) => Math.round(p.price / classesOf(p));
/** Ahorro real frente a pagar las mismas clases por separado; 0 si no lo hay. Se calcula siempre desde los precios vigentes. */
export function savingOf(p: Plan, plans: Plan[]) { const one = plans.find((x) => classesOf(x) === 1); return one ? Math.max(0, one.price * classesOf(p) - p.price) : 0; }
/** Plan con el menor valor por clase, solo si es uno y efectivamente ahorra. */
export function bestPlan(plans: Plan[]) { const min = Math.min(...plans.map(perClass)), l = plans.filter((p) => perClass(p) === min); return l.length === 1 && savingOf(l[0], plans) > 0 ? l[0] : null; }
export const isSet = (c: Pick<SeasonCourse, "slots">) => c.slots.some((s) => s.state !== "sin_configurar");
export const seasonAsk = (name: string) => `Hola, me gustaría inscribirme en los cursos de ${name.toLowerCase()} de PRONATACIÓN Pioneros Lautaro. Quisiera consultar por disponibilidad de cupos.`;
