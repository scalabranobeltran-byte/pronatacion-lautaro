import { addDays, todayCL } from "@/lib/utils";
/** Rango de fechas desde la URL, acotado a un año. */
export function range(sp: Record<string, string | undefined>, back = 29, fwd = 0) {
  const ok = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined), t = todayCL(); let from = ok(sp.desde) ?? addDays(t, -back); const to = ok(sp.hasta) ?? addDays(t, fwd); if (from > to) from = to; if (addDays(from, 366) < to) from = addDays(to, -366); return { from, to };
}
