import { AdminHead } from "@/components/admin/kit";
import { OrgList } from "@/components/admin/org-list";
import { requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Row } from "@/lib/types";
export default async function Page() {
  await requirePerm("convenios.gestionar"); const sb = await createClient(); const [o, m] = await Promise.all([sb.from("organizations").select("id,name,rut,contact_name,contact_email,contact_phone,starts_on,ends_on,payroll_deduction,active").order("name"), sb.from("org_members").select("organization_id,status")]);
  const rows = await Promise.all(((o.data ?? []) as Row[]).map(async (x) => ({ ...x, ...((await sb.rpc("org_private", { p_org: x.id })).data as Row[] | null)?.[0], members: (m.data ?? []).filter((k: Row) => k.organization_id === x.id && k.status === "validado").length, pending: (m.data ?? []).filter((k: Row) => k.organization_id === x.id && k.status === "pendiente").length })));
  return <><AdminHead title="Convenios">Organizaciones, validación de trabajadores, planilla y reportes mensuales.</AdminHead><OrgList rows={rows} /></>;
}
