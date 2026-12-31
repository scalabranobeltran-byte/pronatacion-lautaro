import { RangeForm } from "@/components/admin/charts";
import { AdminHead } from "@/components/admin/kit";
import { Reports } from "@/components/admin/reports";
import { Alert } from "@/components/ui";
import { range } from "@/lib/admin/range";
import { requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays, hm } from "@/lib/utils";
import type { Row } from "@/lib/types";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePerm("reportes.ver"); const { from, to } = range(await searchParams); const sb = await createClient(); const days: string[] = []; for (let d = from; d <= to && days.length < 62; d = addDays(d, 1)) days.push(d);
  const [p, b, r, l] = await Promise.all([sb.from("v_payments").select("*").eq("status", "aprobado").gte("created_on", from).lte("created_on", to).order("reviewed_at", { ascending: false }).limit(5000), sb.from("v_bookings").select("*").gte("created_on", from).lte("created_on", to).order("created_at", { ascending: false }).limit(5000), sb.from("v_roster").select("*").not("checked_at", "is", null).gte("date", from).lte("date", to).order("date", { ascending: false }).limit(5000), Promise.all(days.map((d) => sb.rpc("lane_board", { p_date: d })))]);
  const occ = new Map<string, Row>(); for (const x of l.flatMap((k) => (k.data ?? []) as Row[])) { if (!x.lane_id || x.status !== "programada") continue; const k = x.activity + x.start_time, o = occ.get(k) ?? { id: k, activity: x.activity, hour: hm(x.start_time), ids: new Set(), capacity: 0, taken: 0 }; o.ids.add(x.session_id); o.capacity += x.capacity; o.taken += x.taken; occ.set(k, o); }
  const capped = [p, b, r].some((x) => (x.data?.length ?? 0) >= 1000);
  return <><AdminHead title="Reportes" right={<RangeForm from={from} to={to} />}>Todas las tablas se exportan a Excel con los filtros aplicados.</AdminHead>{capped && <Alert tone="orange" className="mb-4">El periodo tiene más registros de los que se muestran. Acorta las fechas para exportar todo.</Alert>}<Reports period={`${from}_${to}`} data={{ ingresos: p.data ?? [], reservas: b.data ?? [], asistencia: r.data ?? [], ocupacion: [...occ.values()].map(({ ids, ...o }) => ({ ...o, sessions: ids.size, pct: o.capacity ? Math.round((100 * o.taken) / o.capacity) : 0 })).sort((x: Row, y: Row) => y.pct - x.pct) }} /></>;
}
