import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { BarsCard, RangeForm } from "@/components/admin/charts";
import { AdminHead } from "@/components/admin/kit";
import { Alert, Card } from "@/components/ui";
import { range } from "@/lib/admin/range";
import { can, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { placeLink } from "@/lib/contact";
import { getContact } from "@/lib/data";
import { clp, cn, fmtLong, todayCL } from "@/lib/utils";
import type { Row } from "@/lib/types";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireUser("/admin"); if (!can(me, "dashboard.ver")) redirect(can(me, "reservas.ver") ? "/admin/reservas" : "/admin/asistencia");
  const { from, to } = range(await searchParams); const sb = await createClient();
  const [{ data }, { data: bank }, { count: lanes }, contact] = await Promise.all([sb.rpc("dashboard", { p_from: from, p_to: to }), sb.from("settings").select("value").eq("key", "bank").maybeSingle(), sb.from("schedule_lanes").select("schedule_id", { count: "exact", head: true }), getContact()]); const d = (data ?? {}) as Row;
  const todo: [number, string, string][] = [[d.pending_payments, "pagos por validar", "/admin/pagos"], [d.pending_rentals, "solicitudes de arriendo", "/admin/reservas?ver=arriendos"], [d.pending_evaluations, "evaluaciones por agendar", "/admin/alumnos?ver=evaluaciones"], [d.expiring, "mensualidades por vencer en 7 días", "/admin/mensualidades"]];
  const T = ({ label, value, big, sub }: { label: string; value: React.ReactNode; big?: boolean; sub?: string }) => <Card className={cn("p-4 sm:p-5", big && "border-navy bg-navy text-white")}><p className={cn("text-sm font-semibold", big ? "text-white/70" : "text-soft")}>{label}</p><p className={cn("mt-1 text-[1.4rem] font-extrabold sm:text-[1.8rem] leading-tight tracking-tight", !big && "text-navy")}>{value}</p>{sub && <p className={cn("text-[13px]", big ? "text-white/65" : "text-soft")}>{sub}</p>}</Card>;
  return <><AdminHead title="Dashboard" right={<RangeForm from={from} to={to} />}><span className="first-letter:uppercase inline-block">{fmtLong(todayCL())}</span></AdminHead>
    {(!bank?.value || !lanes) && <Alert tone="orange" className="mb-6"><strong>Falta configurar para recibir reservas en línea:</strong> {!lanes && <Link className="underline" href="/admin/calendario">cupos por carril en cada horario</Link>}{!lanes && !bank?.value && " y "}{!bank?.value && <Link className="underline" href="/admin/configuracion">datos bancarios</Link>}.</Alert>}
    {!placeLink(contact) && <Alert tone="orange" className="mb-6"><strong>Falta el punto exacto del mapa.</strong> Hasta entonces el sitio no muestra el mapa ni las rutas. <Link className="underline" href="/admin/configuracion?ver=ubicacion">Ingresar ubicación</Link></Alert>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><T big label="Ingresos de hoy" value={clp(d.income_today)} sub="Pagos aprobados" /><T label="Ingresos del mes" value={clp(d.income_month)} sub={d.payroll_month ? `+ ${clp(d.payroll_month)} por planilla` : "Pagos aprobados"} /><T label="Reservas de hoy" value={d.bookings_today} /><T label="Cupos disponibles hoy" value={d.spots_today} sub="En sesiones por comenzar" /><T label="Ocupación del periodo" value={d.occupancy === null || d.occupancy === undefined ? "—" : `${String(d.occupancy).replace(".", ",")}%`} /><T label="Clientes activos" value={d.active_clients} /><T label="Pagos pendientes" value={d.pending_payments} /><T label="Mensualidades por vencer" value={d.expiring} sub="Próximos 7 días" /></div>
    {todo.some(([n]) => n > 0) && <Card className="mt-4 divide-y">{todo.filter(([n]) => n > 0).map(([n, l, h]) => <Link key={l} href={h} className="flex items-center gap-4 px-5 py-3.5 hover:bg-mist"><strong className="w-8 text-xl font-extrabold text-warn">{n}</strong><span className="font-semibold">{l}</span><ArrowRight className="ml-auto size-5 text-sport" /></Link>)}</Card>}
    <div className="mt-4 grid gap-4 lg:grid-cols-2"><BarsCard className="lg:col-span-2" title="Ingresos aprobados por día" data={d.income_series ?? []} x="date" y="total" money dates /><BarsCard title="Reservas confirmadas por actividad" data={d.by_activity ?? []} x="name" y="bookings" horizontal unit="reservas" /><BarsCard title="Personas por horario" data={d.by_hour ?? []} x="hour" y="people" unit="personas" /></div></>;
}
