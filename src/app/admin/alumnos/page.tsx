import { AdminHead } from "@/components/admin/kit";
import { Students } from "@/components/admin/people";
import { can, requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Row } from "@/lib/types";
export default async function Page({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const me = await requirePerm("clientes.ver"); const { ver } = await searchParams; const sb = await createClient(); const [s, e, i] = await Promise.all([sb.from("v_students").select("*").order("full_name").limit(1000), sb.from("v_evaluations").select("*").order("created_at", { ascending: false }).limit(500), sb.from("instructors").select("id,full_name").eq("active", true)]);
  return <><AdminHead title="Alumnos" /><Students key={ver ?? ""} students={s.data ?? []} evaluations={e.data ?? []} instructors={(i.data ?? []).map((x: Row) => [x.id, x.full_name])} tab={ver === "evaluaciones" ? ver : "alumnos"} canEdit={can(me, "clientes.gestionar")} /></>;
}
