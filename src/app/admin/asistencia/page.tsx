import { Attendance } from "@/components/admin/checkin";
import { AdminHead } from "@/components/admin/kit";
import { requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayCL } from "@/lib/utils";
import type { Row } from "@/lib/types";
export default async function Page({ searchParams }: { searchParams: Promise<{ fecha?: string }> }) {
  await requirePerm("asistencia.registrar"); const sp = await searchParams, date = /^\d{4}-\d{2}-\d{2}$/.test(sp.fecha ?? "") ? sp.fecha! : todayCL(); const sb = await createClient(); const { data } = await sb.from("v_roster").select("*").eq("date", date).order("start_time").order("participant_name").limit(1000); const rows = (data ?? []) as Row[];
  return <><AdminHead title="Asistencia y QR" right={<form className="flex items-end gap-2"><label className="text-[13px] font-bold text-soft">Fecha<input type="date" name="fecha" defaultValue={date} className="mt-1 block h-11 min-h-0! rounded-xl border border-[#C6D2DD] bg-white px-3 text-sm text-ink" /></label><button className="h-11 rounded-xl bg-navy px-4 text-sm font-bold text-white">Ver</button></form>} /><Attendance key={date} roster={rows} sessions={[...new Map(rows.map((r) => [r.session_id, r])).values()]} /></>;
}
