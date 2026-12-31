import { AdminHead } from "@/components/admin/kit";
import { Clients } from "@/components/admin/people";
import { can, requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Row } from "@/lib/types";
export default async function Page() {
  const me = await requirePerm("clientes.ver"); const sb = await createClient(); const [p, b] = await Promise.all([sb.from("profiles").select("*").order("created_at", { ascending: false }).limit(1000), sb.from("v_bookings").select("user_id,contact_name,contact_email,contact_phone,total,status,created_at").eq("status", "confirmada").order("created_at").limit(1000)]);
  const roles = can(me, "usuarios.roles"), { data: steps } = roles ? await sb.rpc("staff_mfa_status") : { data: null }, two = new Map(((steps ?? []) as Row[]).map((x) => [x.user_id, x.active ? "Activo" : "Pendiente"]));
  const sum = new Map<string, Row>(); for (const x of (b.data ?? []) as Row[]) { const k = x.contact_email.toLowerCase(), s = sum.get(k) ?? { id: k, full_name: x.contact_name, email: k, phone: x.contact_phone, role: "sin cuenta", created_at: x.created_at, bookings: 0, spent: 0 }; s.bookings++; s.spent += x.total; sum.set(k, s); }
  const users = ((p.data ?? []) as Row[]).map((u) => { const s = sum.get(u.email.toLowerCase()); sum.delete(u.email.toLowerCase()); return { ...u, bookings: s?.bookings ?? 0, spent: s?.spent ?? 0, two_step: two.get(u.id) ?? "" }; });
  return <><AdminHead title="Clientes">Personas con cuenta y clientes que han reservado como invitados.</AdminHead><Clients rows={[...users, ...sum.values()]} canRoles={roles} self={me.id} /></>;
}
