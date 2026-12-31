import { RangeForm } from "@/components/admin/charts";
import { AdminHead, DataTable } from "@/components/admin/kit";
import { OnsitePayments, PendingPayments } from "@/components/admin/payments";
import { range } from "@/lib/admin/range";
import { can, requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requirePerm("pagos.ver"); const { from, to } = range(await searchParams); const sb = await createClient();
  const [p, h, o] = await Promise.all([sb.from("v_payments").select("*").eq("status", "en_revision").order("created_at"), sb.from("v_payments").select("*").gte("created_on", from).lte("created_on", to).order("created_at", { ascending: false }).limit(1000), sb.from("v_bookings").select("*").eq("payment_method", "presencial").eq("status", "pendiente_pago").order("period_start").order("start_time").limit(200)]);
  return <><AdminHead title="Pagos" right={<RangeForm from={from} to={to} />}>Un comprobante no confirma el pago: verifica siempre el abono en la cuenta.</AdminHead><h2 className="mb-3 text-lg font-extrabold">Por revisar</h2><PendingPayments rows={p.data ?? []} canApprove={can(me, "pagos.aprobar")} /><OnsitePayments rows={o.data ?? []} can={{ approve: can(me, "pagos.aprobar"), charge: can(me, "pagos.cobrar") }} /><h2 className="mb-3 mt-9 text-lg font-extrabold">Historial</h2>
    <DataTable name={`pagos_${from}_${to}`} rows={h.data ?? []} filter={{ key: "status", label: "Estado", options: [["aprobado", "Aprobado"], ["en_revision", "En revisión"], ["rechazado", "Rechazado"], ["comprobante_solicitado", "Comprobante solicitado"]] }} cols={[{ key: "code", label: "Reserva", strong: true, sub: "contact_name" }, { key: "created_at", label: "Fecha", kind: "datetime" }, { key: "activity", label: "Actividad" }, { key: "method", label: "Medio", kind: "method" }, { key: "bank_reference", label: "Referencia" }, { key: "reviewer", label: "Revisado por" }, { key: "status", label: "Estado", kind: "status" }, { key: "amount", label: "Monto", kind: "clp" }]} /></>;
}
