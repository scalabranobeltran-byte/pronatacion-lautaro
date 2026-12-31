import { AdminHead, DataTable } from "@/components/admin/kit";
import { requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
export default async function Page() {
  await requirePerm("reservas.ver"); const sb = await createClient(); const { data } = await sb.from("v_memberships").select("*").order("ends_on").limit(1000);
  return <><AdminHead title="Mensualidades">Planes mensuales, paquetes y cursos contratados. El sistema avisa al cliente antes del vencimiento.</AdminHead><DataTable name="mensualidades" rows={data ?? []} filter={{ key: "state", label: "Estado", options: [["activa", "Activa"], ["por_vencer", "Por vencer"], ["vencida", "Vencida"], ["por_iniciar", "Por iniciar"]] }} cols={[{ key: "participant_name", label: "Alumno o cliente", strong: true, sub: "contact_phone" }, { key: "plan", label: "Plan", sub: "activity" }, { key: "start_time", label: "Horario" }, { key: "starts_on", label: "Inicio", kind: "date" }, { key: "ends_on", label: "Vence", kind: "date" }, { key: "classes_used", label: "Usadas" }, { key: "classes_total", label: "Total" }, { key: "state", label: "Estado", kind: "status" }, { key: "total", label: "Valor", kind: "clp" }]} /></>;
}
