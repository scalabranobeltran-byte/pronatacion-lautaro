import type { Metadata } from "next";
import { SwimFlow } from "@/components/booking/swim/flow";
import { Wizard } from "@/components/booking/wizard";
import { getMe } from "@/lib/auth";
import { getCatalog } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { passes, SWIM } from "@/lib/swim";
import { todayCL } from "@/lib/utils";
import type { Row } from "@/lib/types";
export const metadata: Metadata = { title: "Reservar" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const [init, c, me, sb] = await Promise.all([searchParams, getCatalog(), getMe(), createClient()]), key = JSON.stringify(init);
  const students = me ? (await sb.from("v_students").select("*").eq("guardian_id", me.id).eq("active", true).order("full_name")).data ?? [] : [];
  // Nado libre por 1 o 2 horas entra directo a su propia reserva; sus planes mensuales y las demás actividades usan el asistente general.
  const swim = init.actividad === SWIM ? c.activities.find((a) => a.slug === SWIM && a.enrollment_open) : undefined, { one, two } = passes(c.plans, swim?.id ?? "");
  if (swim && one && (!init.plan || init.plan === one.code || init.plan === two?.code)) {
    const [promos, mine, days] = await Promise.all([sb.rpc("group_promos", { p_activity: swim.id }), me ? sb.rpc("my_swim_plans") : null, sb.from("special_dates").select("*").gte("date", todayCL()).order("date")]);
    return <SwimFlow key={key} activity={swim} plans={c.plans} settings={c.settings} me={me} students={students} promos={promos.data ?? []} mine={mine?.data ?? []} holidays={Object.fromEntries((days.data ?? []).filter((d: Row) => d.kind === "feriado").map((d: Row) => [d.date, d.reason]))} init={init} />;
  }
  const org = c.orgId ? await sb.from("organizations").select("payroll_deduction").eq("id", c.orgId).maybeSingle() : null;
  return <Wizard key={key} activities={c.activities} plans={c.plans} courses={c.courses} settings={c.settings} me={me} students={students} payroll={!!org?.data?.payroll_deduction} init={init} />;
}
