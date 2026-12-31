import { AdminHead } from "@/components/admin/kit";
import { LaneBoard } from "@/components/admin/lanes";
import { can, requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { hm, todayCL } from "@/lib/utils";
import type { Row } from "@/lib/types";
export default async function Page({ searchParams }: { searchParams: Promise<{ fecha?: string; hora?: string }> }) {
  const me = await requirePerm("reservas.ver"); const sp = await searchParams, date = /^\d{4}-\d{2}-\d{2}$/.test(sp.fecha ?? "") ? sp.fecha! : todayCL(); const sb = await createClient();
  const [{ data }, i, a] = await Promise.all([sb.rpc("lane_board", { p_date: date }), sb.from("instructors").select("id,full_name").eq("active", true).order("full_name"), sb.from("activities").select("id,name").order("sort")]); const rows = (data ?? []) as Row[]; const starts = [...new Set(rows.map((r) => hm(r.start_time)))].sort();
  const now = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" }).format(new Date()); const start = starts.includes(sp.hora ?? "") ? sp.hora! : (date === todayCL() ? starts.filter((s) => s <= now).at(-1) : undefined) ?? starts[0] ?? "";
  return <><AdminHead title="Control de carriles">Distribución de los seis carriles en cada horario. Un carril no puede recibir dos actividades que se crucen.</AdminHead><LaneBoard key={date} date={date} rows={rows} start={start} canEdit={can(me, "carriles.gestionar")} instructors={(i.data ?? []).map((x: Row) => [x.id, x.full_name])} activities={(a.data ?? []).map((x: Row) => [x.id, x.name])} /></>;
}
