import { z } from "zod";
import { GEAR_ICONS, type GearIcon } from "./gear";
import { es } from "zod/locales";
import { embedGap, embedUrl, googleUrl, inRegion, wazeUrl } from "./contact";
z.config(es());
const phone = z.string().trim().refine((v) => { const d = v.replace(/\D/g, ""); return d.length >= 8 && d.length <= 15; }, "Ingresa un teléfono válido, por ejemplo +56 9 1234 5678.");
const email = z.string().trim().toLowerCase().pipe(z.email("Ingresa un correo válido."));
const name = z.string().trim().min(3, "Ingresa nombre y apellido.").max(120);
const password = z.string().min(10, "Usa al menos 10 caracteres.").max(72);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Selecciona una fecha.");
const time = z.string().regex(/^\d{2}:\d{2}/, "Selecciona un horario.");
const uuid = z.uuid();
export const rutOk = (v: string) => { const s = v.replace(/[^0-9kK]/g, "").toUpperCase(); if (s.length < 7) return false; let m = 2, t = 0; for (const c of s.slice(0, -1).split("").reverse()) { t += +c * m; m = m === 7 ? 2 : m + 1; } const r = 11 - (t % 11); return s.slice(-1) === (r === 11 ? "0" : r === 10 ? "K" : String(r)); };
const rut = z.string().trim().refine((v) => !v || rutOk(v), "El RUT no es válido.");

export const contactSchema = z.object({ name, email, phone, participant_name: z.string().trim().max(120).optional(), notes: z.string().trim().max(500).optional() });
export type ContactInput = z.infer<typeof contactSchema> & { age?: number; relationship?: string };
/** Implementos de uso obligatorio, editados desde el panel. */
export const gearSchema = z.object({
  title: z.string().trim().min(3, "Ingresa el título.").max(80), subtitle: z.string().trim().max(200), closing: z.string().trim().max(120),
  items: z.array(z.object({ icon: z.enum(Object.keys(GEAR_ICONS) as [GearIcon, ...GearIcon[]]), name: z.string().trim().min(2, "Cada implemento necesita un nombre.").max(50), text: z.string().trim().max(120, "Cada frase puede tener hasta 120 caracteres."), active: z.boolean() })).max(8, "Puedes registrar hasta 8 implementos."),
  also: z.array(z.string().trim().min(1).max(40)).max(8),
});
export const RELATIONSHIPS = ["Madre", "Padre", "Tutor o tutora legal", "Abuela o abuelo", "Otro familiar"];
export const ADULT = 18;
/** Inscripción a cursos de temporada: alumno con edad y, si es menor, los datos de su apoderado. Un adulto es su propio contacto. */
export const seasonContactSchema = (min: number | null) => z.object({
  participant_name: z.string().trim().min(3, "Ingresa nombre y apellido del alumno.").max(120), age: z.coerce.number("Ingresa la edad.").int("Ingresa la edad en años cumplidos.").min(1, "Ingresa la edad.").max(110, "Revisa la edad."),
  name: z.string().trim().max(120).optional(), relationship: z.string().trim().max(40).optional(), email, phone, notes: z.string().trim().max(500).optional(),
}).superRefine((v, ctx) => {
  if (min !== null && v.age < min) ctx.addIssue({ code: "custom", path: ["age"], message: `Este curso es desde los ${min} años.` });
  if (v.age < ADULT && (v.name?.length ?? 0) < 3) ctx.addIssue({ code: "custom", path: ["name"], message: "Ingresa nombre y apellido del apoderado." });
  if (v.age < ADULT && !v.relationship) ctx.addIssue({ code: "custom", path: ["relationship"], message: "Selecciona el parentesco." });
}).transform((v) => ({ ...v, name: v.age < ADULT ? v.name! : v.participant_name, relationship: v.age < ADULT ? v.relationship : undefined }));
export const bookingSchema = contactSchema.extend({
  plan_id: uuid, course_id: uuid.nullish(), date: date.nullish(), time: time.nullish(), time_weekend: time.nullish(), people: z.coerce.number().int().min(1).max(50), student_id: uuid.nullish(), age: z.number().int().min(1).max(110).nullish(),
  relationship: z.string().trim().max(40).nullish(), gear_accepted: z.boolean().optional(),
  coupon: z.string().trim().max(40).optional(), gift_card: z.string().trim().max(40).optional(), idempotency_key: uuid, payment_method: z.enum(["transferencia", "presencial", "planilla", "efectivo", "debito", "credito"]).default("transferencia"),
  source: z.enum(["web", "presencial", "whatsapp"]).default("web"), hold_minutes: z.number().int().min(5).max(4320).nullish(), confirm: z.boolean().optional(), reference: z.string().trim().max(80).optional(),
});
/** Consulta del total con un código. El correo todavía puede estar a medio escribir: solo sirve para límites por cliente. */
export const quoteSchema = z.object({ plan_id: uuid, course_id: uuid.nullish(), date: date.nullish(), time: time.nullish(), time_weekend: time.nullish(), people: z.coerce.number().int().min(1).max(50), age: z.number().int().min(1).max(110).nullish(), coupon: z.string().trim().max(40).nullish(), gift_card: z.string().trim().max(40).nullish(), email: z.string().trim().max(160).nullish() });
export const planSessionSchema = z.object({ membership: uuid, from: date, date, time, gear_accepted: z.boolean() });
const limit = z.union([z.literal("").transform(() => null), z.null(), z.coerce.number("Ingresa un número.").int("Los límites deben ser números enteros.").min(1, "Los límites parten en 1. Déjalos vacíos si no quieres límite.").max(100000)]);
const day = z.union([z.literal("").transform(() => null), z.null(), date]);
/** Promoción "Pagan 4 y la quinta persona entra gratis". */
export const groupPromoSchema = z.object({ active: z.boolean(), starts_on: day, ends_on: day, plan_ids: z.array(uuid).min(1, "Elige al menos una duración."), max_uses: limit, max_uses_per_customer: limit, max_free_people: limit })
  .refine((v) => !v.starts_on || !v.ends_on || v.ends_on >= v.starts_on, { path: ["ends_on"], message: "La fecha de término debe ser igual o posterior al inicio." });
export const loginSchema = z.object({ email, password: z.string().min(1, "Ingresa tu contraseña.") });
export const registerSchema = z.object({ full_name: name, email, phone, password });
export const resetSchema = z.object({ email });
export const codeSchema = z.object({ code: z.string().transform((v) => v.replace(/\D/g, "")).pipe(z.string().length(6, "Escribe los 6 números que muestra la aplicación.")) });
export const newPasswordSchema = z.object({ password });
export const profileSchema = z.object({ full_name: name, phone, rut, birthdate: date.or(z.literal("")) });
export const studentSchema = z.object({ full_name: name, birthdate: date, relationship: z.string().trim().min(2).max(40), notes: z.string().trim().max(500).optional() });
export const messageSchema = z.object({ name, email, phone: z.string().trim().max(30).optional(), subject: z.string().trim().max(120), message: z.string().trim().min(5, "Escribe tu mensaje.").max(2000) });
export const rentalSchema = z.object({ name, email, phone, organization: z.string().trim().min(2, "Indica el nombre del grupo o institución.").max(160), group_type: z.string().max(60), lanes: z.coerce.number().int().min(1).max(6), people: z.coerce.number().int().min(1, "Indica cuántas personas."), weekdays: z.array(z.coerce.number().int().min(1).max(7)).min(1, "Elige al menos un día."), time, start_date: date, message: z.string().trim().max(1000).optional() });
export const waitlistSchema = z.object({ session: uuid, name, email, phone: z.string().trim().max(30).optional(), people: z.coerce.number().int().min(1).max(10) });
const link = (ok: (v: unknown) => string | null, msg: string) => z.string().trim().max(2000).transform((v, ctx) => { if (!v) return null; const u = ok(v); if (!u) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; } return u; });
const coord = z.string().trim().transform((v, ctx) => { if (!v) return null; const n = Number(v.replace(",", ".")); if (!Number.isFinite(n)) { ctx.addIssue({ code: "custom", message: "La latitud y la longitud deben ser números, por ejemplo -38,5." }); return z.NEVER; } return n; });
/** Ubicación y contacto. Los enlaces solo se aceptan si son de Google Maps o Waze. */
export const locationSchema = z.object({
  address: z.string().trim().min(5, "Ingresa la dirección.").max(160), region: z.string().trim().min(3, "Ingresa la región.").max(120), lat: coord, lng: coord,
  maps_url: link(googleUrl, "El enlace de Google Maps no es válido. Cópialo desde Compartir en Google Maps."), waze_url: link(wazeUrl, "El enlace de Waze no es válido. Cópialo desde Compartir en Waze."), embed_url: link(embedUrl, "El código para insertar no es válido. En Google Maps usa Compartir, Insertar un mapa, Copiar HTML."),
  whatsapp: z.string().transform((v) => v.replace(/\D/g, "")).pipe(z.string().regex(/^\d{10,15}$/, "Ingresa el WhatsApp con código de país, por ejemplo +56 9 1234 5678.")),
  instagram: z.string().trim().transform((v) => v.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//, "").replace(/^@|\/.*$/g, "")).pipe(z.string().regex(/^[\w.]{1,30}$/, "El usuario de Instagram no es válido.")),
  directions: z.string().trim().max(600).transform((v) => v || null),
}).superRefine((v, ctx) => {
  if ((v.lat === null) !== (v.lng === null)) ctx.addIssue({ code: "custom", message: "Ingresa la latitud y la longitud, o deja ambas vacías." });
  else if (v.lat !== null && !inRegion(v.lat, v.lng!)) ctx.addIssue({ code: "custom", message: "Ese punto queda fuera de La Araucanía. Revisa los signos (ambos son negativos) y que la latitud vaya primero." });
  else if (v.lat !== null && (embedGap(v.embed_url, v.lat, v.lng!) ?? 0) > 2) ctx.addIssue({ code: "custom", message: "El código para insertar el mapa muestra otro lugar. Cópialo de nuevo para el punto actual o déjalo vacío." });
});
/** Primer error legible de un ZodError. */
export const firstError = (e: z.ZodError) => { const i = e.issues[0]; return /^(Invalid|Too|Expected|Required)/.test(i.message) ? `Revisa el campo “${String(i.path[0] ?? "")}”.` : i.message; };
