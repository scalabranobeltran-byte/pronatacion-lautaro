import { hm, isoDow } from "./utils";
import type { Slot } from "./types";
const min = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);

/** Plan de horario fijo: deja solo las horas que existen en todos los días del plan (el sábado abre más horas que el domingo).
    `all` son los cupos ya cargados; un día del plan sin datos cargados no descarta nada. La base repite esta validación. */
export function commonTimes(list: Slot[], all: Slot[], weekdays: number[], blocks = 1, gap = 0): Slot[] {
  const days = weekdays.map((w) => {
    const byDate = Object.values(Object.groupBy(all.filter((s) => isoDow(s.date) === w), (s) => s.date)) as Slot[][];
    return new Set(byDate.flatMap((d) => d.filter((s) => blocks < 2 || d.some((n) => { const x = min(n.start_time) - min(s.end_time); return x >= 0 && x <= gap; })).map((s) => hm(s.start_time))));
  }).filter((d) => d.size);
  return list.filter((s) => days.every((d) => d.has(hm(s.start_time))));
}
