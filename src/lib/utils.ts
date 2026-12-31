import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...i: ClassValue[]) => twMerge(clsx(i));

export const TZ = "America/Santiago";
export const clp = (n: number | null | undefined) => "$" + Math.round(n ?? 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
/** Fecha de hoy en Chile, AAAA-MM-DD. */
export const todayCL = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
/** Las fechas sin hora se operan siempre en UTC para que nunca se corran un día. */
export const toDate = (iso: string) => new Date(iso.slice(0, 10) + "T12:00:00Z");
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const isoDow = (s: string) => toDate(s).getUTCDay() || 7;
const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", ...o });
const long = f({ weekday: "long", day: "numeric", month: "long" }), short = f({ weekday: "short", day: "numeric", month: "short" }), num = f({ day: "2-digit", month: "2-digit", year: "numeric" }), month = f({ month: "long", year: "numeric" });
export const fmtLong = (s: string) => long.format(toDate(s));
export const fmtShort = (s: string) => short.format(toDate(s)).replace(/\./g, "");
export const fmtDate = (s?: string | null) => (s ? num.format(toDate(s)) : "—");
export const fmtMonth = (s: string) => month.format(toDate(s));
export const fmtDateTime = (s?: string | null) => (s ? new Intl.DateTimeFormat("es-CL", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(s)) : "—");
export const hm = (t?: string | null) => (t ? t.slice(0, 5) : "");
export const DOW = ["", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
export const DOW_LONG = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
export const ageOf = (birth: string) => { const t = todayCL(); return +t.slice(0, 4) - +birth.slice(0, 4) - (t.slice(5) < birth.slice(5) ? 1 : 0); };
