import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { toContact } from "./contact";
import { toGear } from "./gear";
import { hoursOf } from "./hours";
import { toSeason, type SeasonData, type SeasonSlot } from "./season";
import { SWIM, type SwimRow } from "./swim";
import { addDays, hm, todayCL } from "./utils";
import type { Activity, Course, Plan, Row, Schedule } from "./types";

const getSettings = cache(async () => { const sb = await createClient(); const { data } = await sb.from("settings").select("key,value").eq("is_public", true); return Object.fromEntries((data ?? []).map((x: Row) => [x.key, x.value])) as Row; });
/** Dirección, punto del mapa, WhatsApp e Instagram vigentes. */
export const getContact = cache(async () => toContact((await getSettings()).contact));
/** El sitio se muestra como modelo: aviso visible y fuera de los buscadores. */
export const isDemo = cache(async () => (await getSettings()).demo_mode === true);
export const demoRobots = async () => ((await isDemo()) ? { robots: { index: false, follow: false } } : {});
/** Implementos de uso obligatorio vigentes. */
export const getGear = cache(async () => toGear((await getSettings()).gear));
/** Temporada activa (nombre y fechas) o null. */
export const getSeasonInfo = cache(async () => { const s = toSeason((await getSettings()).season); return s.active ? s : null; });
/** Cursos de temporada con sus planes, horarios y cupos reales; null si la temporada está desactivada. */
export const getSeason = cache(async (): Promise<SeasonData | null> => {
  const info = await getSeasonInfo(); if (!info) return null;
  const sb = await createClient(), [{ activities, plans, schedules }, av] = await Promise.all([getCatalog(), sb.rpc("season_availability")]);
  if (av.error) console.error("[temporada]", av.error.message);
  const slots = (av.data ?? []) as SeasonSlot[];
  const courses = activities.filter((a) => a.season).map((activity) => ({ activity, plans: plans.filter((p) => p.activity_id === activity.id), schedules: schedules.filter((s) => s.activity_id === activity.id), slots: slots.filter((s) => s.activity_id === activity.id) })).filter((c) => c.plans.length);
  return courses.length ? { ...info, courses } : null;
});
export type SwimToday = { slots: { start: string; remaining: number }[] };
/** Horarios de nado libre que todavía se pueden reservar hoy. Vacío si no quedan cupos o si la consulta falla. */
export const getSwimToday = cache(async (): Promise<SwimToday> => {
  const sb = await createClient(), day = todayCL(), { data, error } = await sb.rpc("swim_availability", { p_from: day, p_to: day }); if (error) console.error("[nado libre]", error.message);
  return { slots: ((data ?? []) as SwimRow[]).filter((r) => r.state === "disponible" || r.state === "ultimos").map((r) => ({ start: hm(r.start_time), remaining: r.remaining })) };
});
export const isSwim = (a: Activity) => a.slug === SWIM && a.bookable && a.enrollment_open;
/** Contacto y horario de atención para la sección "Cómo llegar". */
export const getLocation = cache(async () => {
  const sb = await createClient(), today = todayCL(); const [contact, { activities, schedules }, sp] = await Promise.all([getContact(), getCatalog(), sb.from("special_dates").select("*").gte("date", today).lte("date", addDays(today, 7)).order("date")]);
  const seasonal = new Set(activities.filter((a) => a.season).map((a) => a.id));
  return { contact, hours: hoursOf(schedules.filter((s) => !seasonal.has(s.activity_id)), sp.data ?? [], today) };
});

export const getCatalog = cache(async () => {
  const sb = await createClient();
  const [a, p, c, s, r, settings, org] = await Promise.all([
    sb.from("activities").select("*").order("sort"), sb.from("plans").select("*").eq("active", true).order("sort"),
    sb.from("courses").select("*").order("start_date"), sb.from("schedules").select("*").eq("active", true).order("start_time"),
    sb.from("rental_rates").select("*").order("min_lanes"), getSettings(), sb.rpc("my_active_org"),
  ]);
  if (a.error) console.error("[catálogo]", a.error.message);
  const season = toSeason(settings.season).active;
  return {
    // El personal puede leer cursos de temporada desactivados: aquí se ocultan igual que para el público.
    activities: ((a.data ?? []) as Activity[]).filter((x) => season || !x.season), plans: (p.data ?? []) as Plan[], courses: (c.data ?? []) as Course[], schedules: (s.data ?? []) as Schedule[],
    rates: (r.data ?? []) as Row[], settings, orgId: org.data as string | null,
  };
});
