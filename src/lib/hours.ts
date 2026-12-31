import { addDays, DOW_LONG, fmtLong, hm, isoDow, TZ, todayCL } from "./utils";
import type { Row, Schedule } from "./types";
type Range = [open: string, close: string];
export type Hours = { week: { days: string; hours: string }[]; status: { open: boolean; text: string } | null; notices: string[] };
const PAUSE = 30; // minutos: una pausa más corta entre bloques no se muestra como cierre
const min = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const merge = (list: Schedule[]) => list.map((s): Range => [hm(s.start_time), hm(s.end_time)]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).reduce<Range[]>((o, r) => { const l = o.at(-1); if (l && min(r[0]) - min(l[1]) <= PAUSE) l[1] = r[1] > l[1] ? r[1] : l[1]; else o.push([...r]); return o; }, []);
const minus = (list: Range[], a: string, b: string) => list.flatMap(([o, c]): Range[] => (b <= o || a >= c ? [[o, c]] : [...(o < a ? [[o, a] as Range] : []), ...(b < c ? [[b, c] as Range] : [])]));
const show = (list: Range[]) => list.map(([o, c]) => `${o} a ${c}`).join(" y ");
const nowCL = () => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date());

/** Horario de atención calculado desde los horarios activos y los feriados o cierres del calendario: cambia solo cuando ellos cambian. */
export function hoursOf(schedules: Schedule[], special: Row[], today = todayCL(), now = nowCL()): Hours {
  const base = schedules.filter((s) => !s.course_id && !s.week_of_month && (!s.valid_from || s.valid_from <= today) && (!s.valid_until || s.valid_until >= today)), byDay = (d: number) => merge(base.filter((s) => s.weekdays.includes(d))), holiday = merge(base.filter((s) => s.on_holidays));
  const day = (date: string) => {
    const mine = special.filter((s) => s.date === date), closed = mine.find((s) => s.kind === "cierre" && !s.start_time), fest = mine.find((s) => s.kind === "feriado"), partial = mine.filter((s) => s.kind === "cierre" && s.start_time);
    const hours = closed ? [] : partial.reduce<Range[]>((h, p) => minus(h, hm(p.start_time), hm(p.end_time)), fest ? holiday : byDay(isoDow(date)));
    return { hours, partial, main: (closed ?? fest)?.reason as string | undefined };
  };
  const week: Hours["week"] = [], groups: { from: number; to: number; hours: string }[] = [];
  for (let d = 1; d <= 7; d++) { const hours = show(byDay(d)), last = groups.at(-1); if (!hours) continue; if (last && last.to === d - 1 && last.hours === hours) last.to = d; else groups.push({ from: d, to: d, hours }); }
  for (const g of groups) week.push({ days: DOW_LONG[g.from] + (g.to > g.from ? (g.to - g.from > 1 ? " a " : " y ") + DOW_LONG[g.to].toLowerCase() : ""), hours: g.hours });
  if (!week.length) return { week, status: null, notices: [] };
  if (holiday.length) { const w = week.find((x) => x.hours === show(holiday)); if (w) w.days = w.days.replace(" y ", ", ") + " y festivos"; else week.push({ days: "Festivos", hours: show(holiday) }); }

  const t = day(today), open = t.hours.find(([o, c]) => o <= now && now < c), later = t.hours.find(([o]) => o > now), next = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, date: addDays(today, n) })).map((x) => ({ ...x, at: day(x.date).hours[0]?.[0] })).find((x) => x.at);
  const then = next ? ` ${next.n === 1 ? "Mañana abrimos" : `Abrimos el ${fmtLong(next.date).split(",")[0]}`} a las ${next.at}.` : "", why = t.main ?? t.partial[0]?.reason;
  const status = open ? { open: true, text: `Abierto ahora, hasta las ${open[1]}.` } : later ? { open: false, text: later === t.hours[0] ? `Hoy abrimos a las ${later[0]}.` : `Cerrado en este momento. Volvemos a abrir a las ${later[0]}.` } : { open: false, text: (t.hours.length ? "Cerrado por hoy." : `Hoy no abrimos${why ? ` (${why})` : ""}.`) + then };
  const notices = Array.from({ length: 8 }, (_, n) => addDays(today, n)).flatMap((date) => { const d = day(date), l = fmtLong(date).replace(/^./, (c) => c.toUpperCase()); return [...(d.main ? [`${l}, ${d.main}: ${show(d.hours) || "cerrado"}.`] : []), ...(d.main && !d.hours.length ? [] : d.partial.map((p) => `${l}: cerrado de ${hm(p.start_time)} a ${hm(p.end_time)} (${p.reason}).`))]; });
  return { week, status, notices };
}
