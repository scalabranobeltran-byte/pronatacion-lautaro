import { AdminHead, Manager } from "@/components/admin/kit";
import { requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Row } from "@/lib/types";
export default async function Page() {
  await requirePerm("profesores.gestionar"); const sb = await createClient(); const [i, p] = await Promise.all([sb.from("instructors").select("*").order("full_name"), sb.from("profiles").select("id,full_name,email").eq("role", "profesor")]);
  return <><AdminHead title="Profesores">Asígnalos a horarios en Calendario o a un carril puntual en Control de carriles.</AdminHead><Manager entity="instructors" rows={i.data ?? []} opts={{ teacher_accounts: (p.data ?? []).map((x: Row) => [x.id, x.full_name || x.email]) }} cols={[{ key: "full_name", label: "Nombre", strong: true, sub: "email" }, { key: "phone", label: "Teléfono" }, { key: "bio", label: "Especialidad" }, { key: "active", label: "Activo", kind: "bool" }]} /></>;
}
