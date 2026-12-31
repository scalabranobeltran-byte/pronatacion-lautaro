import { RangeForm } from "@/components/admin/charts";
import { AdminHead } from "@/components/admin/kit";
import { SeasonAdmin } from "@/components/admin/season";
import { range } from "@/lib/admin/range";
import { can, requirePerm } from "@/lib/auth";
import { toSeason } from "@/lib/season";
import { createClient } from "@/lib/supabase/server";
import { addDays, todayCL } from "@/lib/utils";
import type { Row } from "@/lib/types";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requirePerm("reservas.ver"), sp = await searchParams, sb = await createClient(), today = todayCL();
  const { data: st } = await sb.from("settings").select("key,value").in("key", ["season", "gear", "bank"]), val = (k: string) => (st as Row[] | null)?.find((s) => s.key === k)?.value;
  // Sin fechas en el enlace se muestra la temporada completa.
  const season = toSeason(val("season")), { from, to } = range({ desde: sp.desde ?? season.starts_on ?? addDays(today, -90), hasta: sp.hasta ?? season.ends_on ?? addDays(today, 90) });
  const enrolled = async () => { const all: Row[] = []; for (let i = 0; i < 5; i++) { const { data } = await sb.from("v_season_enrollments").select("*").gte("period_end", from).lte("period_start", to).order("created_at", { ascending: false }).range(i * 1000, i * 1000 + 999); all.push(...(data ?? [])); if ((data?.length ?? 0) < 1000) break; } return all; };
  const [rows, pay, income, acts, plans, sch, lanes, ins, hol, slots] = await Promise.all([enrolled(),
    can(me, "pagos.ver") ? sb.from("v_payments").select("*").not("season", "is", null).eq("status", "en_revision").order("created_at") : { data: [] }, sb.rpc("season_income", { p_from: from, p_to: to }),
    sb.from("activities").select("*").not("season", "is", null).order("sort"), sb.from("plans").select("*").order("sort"), sb.from("schedules").select("*").order("start_time"), sb.from("schedule_lanes").select("*"),
    sb.from("instructors").select("id,full_name").eq("active", true).order("full_name"), sb.from("special_dates").select("*").gte("date", season.starts_on ?? today).lte("date", season.ends_on ?? addDays(today, 120)).order("date"), sb.rpc("season_availability")]);
  const activities = (acts.data ?? []) as Row[], ids = activities.map((a) => a.id);
  return <><AdminHead title="Cursos de verano" right={<RangeForm from={from} to={to}>{sp.ver && <input type="hidden" name="ver" value={sp.ver} />}</RangeForm>}>Alumnos, clases e ingresos del periodo seleccionado. Los pagos se confirman solo después de tu revisión.</AdminHead>
    <SeasonAdmin season={season} gear={val("gear")} bank={val("bank") !== null && val("bank") !== undefined} rows={rows} payments={pay.data ?? []} income={income.data ?? []} activities={activities} plans={((plans.data ?? []) as Row[]).filter((p) => ids.includes(p.activity_id))}
      schedules={((sch.data ?? []) as Row[]).filter((s) => ids.includes(s.activity_id)).map((s) => ({ ...s, schedule_lanes: ((lanes.data ?? []) as Row[]).filter((l) => l.schedule_id === s.id) }))} slots={slots.data ?? []} holidays={hol.data ?? []} instructors={((ins.data ?? []) as Row[]).map((x) => [x.id, x.full_name])}
      can={{ edit: can(me, "catalogo.gestionar"), gear: can(me, "configuracion.gestionar"), manage: can(me, "reservas.gestionar"), attend: can(me, "asistencia.registrar"), pay: can(me, "pagos.ver"), approve: can(me, "pagos.aprobar"), charge: can(me, "pagos.cobrar") }} start={sp.ver} /></>;
}
