import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AdminHead } from "@/components/admin/kit";
import { ScheduleAdmin } from "@/components/admin/schedule";
import { Button } from "@/components/ui";
import { can, requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays, isoDow, todayCL } from "@/lib/utils";
import type { Row } from "@/lib/types";
export default async function Page({ searchParams }: { searchParams: Promise<{ semana?: string; ver?: string }> }) {
  const me = await requirePerm("reservas.ver"); const sp = await searchParams, today = todayCL(), base = /^\d{4}-\d{2}-\d{2}$/.test(sp.semana ?? "") ? sp.semana! : today, mon = addDays(base, 1 - isoDow(base)); const sb = await createClient(); const dates = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const [boards, s, sl, c, cs, sd, a, i, p, last] = await Promise.all([Promise.all(dates.map((d) => sb.rpc("lane_board", { p_date: d }))), sb.from("schedules").select("*").order("start_time"), sb.from("schedule_lanes").select("*"), sb.from("courses").select("*").order("start_date", { ascending: false }), sb.from("sessions").select("course_id").not("course_id", "is", null), sb.from("special_dates").select("*").gte("date", today).order("date"), sb.from("activities").select("*").order("sort"), sb.from("instructors").select("id,full_name").eq("active", true).order("full_name"), sb.from("plans").select("id,name,kind"), sb.from("sessions").select("date").order("date", { ascending: false }).limit(1)]);
  const group = (rows: Row[]) => [...rows.reduce((m: Map<string, Row>, r) => { const x = m.get(r.session_id) ?? { ...r, capacity: 0, taken: 0, state: r.status }; x.capacity += r.capacity ?? 0; x.taken += r.lane_id ? r.taken : 0; return m.set(r.session_id, x); }, new Map()).values()];
  const lanesOf = (id: string) => (sl.data ?? []).filter((l: Row) => l.schedule_id === id);
  return <><AdminHead title="Calendario" right={<div className="flex gap-2"><Button asChild variant="outline" size="icon"><Link href={`/admin/calendario?semana=${addDays(mon, -7)}`} aria-label="Semana anterior"><ChevronLeft /></Link></Button><Button asChild variant="outline"><Link href="/admin/calendario">Hoy</Link></Button><Button asChild variant="outline" size="icon"><Link href={`/admin/calendario?semana=${addDays(mon, 7)}`} aria-label="Semana siguiente"><ChevronRight /></Link></Button></div>} />
    <ScheduleAdmin start={sp.ver} days={dates.map((date, k) => ({ date, items: group((boards[k].data ?? []) as Row[]) }))} schedules={(s.data ?? []).filter((x: Row) => !x.course_id).map((x: Row) => ({ ...x, schedule_lanes: lanesOf(x.id) }))} courses={(c.data ?? []).map((x: Row) => ({ ...x, sessions: (cs.data ?? []).filter((k: Row) => k.course_id === x.id).length, schedule_lanes: lanesOf((s.data ?? []).find((k: Row) => k.course_id === x.id)?.id ?? "") }))} special={sd.data ?? []} activities={a.data ?? []} canEdit={can(me, "catalogo.gestionar")} lastDate={(last.data as Row[] | null)?.[0]?.date ?? null}
      opts={{ activities: (a.data ?? []).filter((x: Row) => x.bookable).map((x: Row) => [x.id, x.name]), instructors: (i.data ?? []).map((x: Row) => [x.id, x.full_name]), course_plans: (p.data ?? []).filter((x: Row) => x.kind === "curso").map((x: Row) => [x.id, x.name]) }} /></>;
}
