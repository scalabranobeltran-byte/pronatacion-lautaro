import { AdminHead } from "@/components/admin/kit";
import { SettingsAdmin } from "@/components/admin/settings";
import { can, requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Row } from "@/lib/types";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { ver } = await searchParams;
  const me = await requirePerm("configuracion.gestionar"); const sb = await createClient();
  const [s, a, p, r, rp, au, n, m] = await Promise.all([sb.from("settings").select("*").order("label"), sb.from("activities").select("*").order("sort"), sb.from("plans").select("*").order("sort"), sb.from("rental_rates").select("*").order("min_lanes"), sb.from("role_permissions").select("*"), sb.from("audit_log").select("*").order("id", { ascending: false }).limit(300), sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(200), sb.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(200)]);
  return <><AdminHead title="Configuración" /><SettingsAdmin key={ver} start={ver === "ubicacion" ? ver : undefined} settings={s.data ?? []} activities={a.data ?? []} plans={p.data ?? []} rates={r.data ?? []} perms={rp.data ?? []} audit={au.data ?? []} notifications={n.data ?? []} messages={m.data ?? []} mailOn={!!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)} canRoles={can(me, "usuarios.roles")} opts={{ activities: (a.data ?? []).map((x: Row) => [x.id, x.name]) }} /></>;
}
