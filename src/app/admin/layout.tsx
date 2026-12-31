import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/shell";
import { can, isStaff, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
export const metadata: Metadata = { title: "Administración", robots: { index: false, follow: false } };
export default async function Layout({ children }: { children: React.ReactNode }) {
  const me = await requireUser("/admin"); if (!isStaff(me)) redirect("/mi-cuenta");
  let pending = 0; if (can(me, "pagos.ver")) { const sb = await createClient(); const { count } = await sb.from("bookings").select("id", { count: "exact", head: true }).eq("status", "pendiente_validacion"); pending = count ?? 0; }
  return <AdminShell name={me.full_name || me.email} role={me.role} perms={me.perms} pending={pending}>{children}</AdminShell>;
}
