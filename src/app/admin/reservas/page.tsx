import { BookingsAdmin } from "@/components/admin/bookings";
import { RangeForm } from "@/components/admin/charts";
import { AdminHead } from "@/components/admin/kit";
import { range } from "@/lib/admin/range";
import { can, requirePerm } from "@/lib/auth";
import { getCatalog } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requirePerm("reservas.ver"); const sp = await searchParams, { from, to } = range(sp, 7, 30); const sb = await createClient();
  const [b, r, c] = await Promise.all([sb.from("v_bookings").select("*").gte("period_end", from).lte("period_start", to).order("created_at", { ascending: false }).limit(1000), sb.from("rental_requests").select("*").order("created_at", { ascending: false }).limit(200), getCatalog()]);
  return <><AdminHead title="Reservas" right={<RangeForm from={from} to={to} />}>Se muestran las reservas con sesiones dentro del periodo.</AdminHead><BookingsAdmin key={sp.ver ?? ""} bookings={b.data ?? []} rentals={r.data ?? []} rates={c.rates} activities={c.activities} plans={c.plans} courses={c.courses} gap={Number(c.settings.double_block_max_gap_minutes ?? 0)} onsite={!!c.settings.onsite_pay} tab={sp.ver === "arriendos" ? "arriendos" : "reservas"} can={{ manage: can(me, "reservas.gestionar"), approve: can(me, "pagos.aprobar"), charge: can(me, "pagos.cobrar") }} /></>;
}
