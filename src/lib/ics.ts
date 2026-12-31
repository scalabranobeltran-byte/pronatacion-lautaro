import { fullAddress, type Contact } from "./contact";
import { gearText, type Gear } from "./gear";
import { TZ } from "./utils";
import type { BookingView } from "./types";

/** Una visita por día: los dos bloques de un pase de 2 horas se muestran como una sola entrada y salida. */
export function visits(b: Pick<BookingView, "sessions">) {
  const m = new Map<string, { date: string; start: string; end: string }>();
  for (const s of b.sessions) { const v = m.get(s.date); if (!v) m.set(s.date, { ...s }); else { if (s.start < v.start) v.start = s.start; if (s.end > v.end) v.end = s.end; } }
  return [...m.values()].sort((a, c) => a.date.localeCompare(c.date));
}
/** Fecha y hora de Chile a UTC, considerando el horario de verano de ese día. */
export function toUtc(date: string, time: string) {
  const t = Date.parse(`${date}T${time}:00Z`), off = (at: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value])); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - at; };
  return new Date(t - off(t - off(t)));
}
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
const title = (b: BookingView) => `${b.activity} en Pronatación${b.status === "confirmada" ? "" : " (pago en revisión)"}`;
const notes = (b: BookingView, gear: Gear) => [`Reserva ${b.code}`, b.people > 1 && `${b.people} personas`, gearText(gear)].filter(Boolean).join(". ").replace(/\.\./g, ".");
const place = (c: Contact) => `Pronatación Pioneros Lautaro, ${fullAddress(c)}`;

/** Archivo de calendario para iPhone, Mac, Outlook y otros. */
export function toIcs(b: BookingView, c: Contact, gear: Gear) {
  const esc = (s: string) => s.replace(/[\\;,]/g, (x) => "\\" + x).replace(/\r?\n/g, "\\n"), fold = (l: string) => { const out: string[] = []; let cur = "", n = 0; for (const ch of l) { const k = new TextEncoder().encode(ch).length; if (n + k > 73) { out.push(cur); cur = " "; n = 1; } cur += ch; n += k; } return [...out, cur].join("\r\n"); };
  const ev = visits(b).flatMap((v) => ["BEGIN:VEVENT", `UID:${b.code}-${v.date}@pronatacion`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(toUtc(v.date, v.start))}`, `DTEND:${stamp(toUtc(v.date, v.end))}`, `SUMMARY:${esc(title(b))}`, `LOCATION:${esc(place(c))}`, `DESCRIPTION:${esc(notes(b, gear))}`, `STATUS:${b.status === "confirmada" ? "CONFIRMED" : "TENTATIVE"}`, "END:VEVENT"]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Pronatacion Pioneros Lautaro//Reservas//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...ev, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
/** Enlace para agregar la próxima visita a Google Calendar. */
export function googleCalendar(b: BookingView, c: Contact, gear: Gear, today: string) {
  const l = visits(b), v = l.find((x) => x.date >= today) ?? l[0]; if (!v) return null;
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: title(b), dates: `${stamp(toUtc(v.date, v.start))}/${stamp(toUtc(v.date, v.end))}`, ctz: TZ, location: place(c), details: notes(b, gear) })}`;
}
