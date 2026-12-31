import "server-only";
import { createClient } from "@/lib/supabase/server";
import { todayCL } from "@/lib/utils";
import type { Row } from "@/lib/types";
export async function loadOrg(id: string, mes?: string) {
  const sb = await createClient(), month = /^\d{4}-\d{2}$/.test(mes ?? "") ? mes! : todayCL().slice(0, 7);
  const [o, priv, m, r, p, pend] = await Promise.all([sb.from("organizations").select("id,name,rut,starts_on,ends_on,payroll_deduction,active,contact_name,contact_email").eq("id", id).maybeSingle(), sb.rpc("org_private", { p_org: id }), sb.from("v_org_members").select("*").eq("organization_id", id).order("full_name"),
    sb.rpc("org_report", { p_org: id, p_month: month + "-01" }), sb.from("org_payments").select("*").eq("organization_id", id).order("paid_on", { ascending: false }), sb.from("v_bookings").select("*").eq("organization_id", id).eq("payment_method", "planilla").eq("status", "pendiente_validacion")]);
  return { org: { ...(o.data as Row), ...((priv.data as Row[] | null)?.[0] ?? {}) } as Row, members: (m.data ?? []) as Row[], report: (r.data ?? []) as Row[], payments: (p.data ?? []) as Row[], pending: (pend.data ?? []) as Row[], month };
}
