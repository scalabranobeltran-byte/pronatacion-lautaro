import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Me } from "./types";

const STAFF = ["superadmin", "admin", "recepcion", "profesor"];
export const getMe = cache(async (): Promise<Me | null> => {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data: p } = await sb.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (!p?.active) return null;
  const [{ data: perms }, { data: verified }] = await Promise.all([sb.from("role_permissions").select("permission").eq("role", p.role), STAFF.includes(p.role) ? sb.rpc("staff_verified") : { data: true }]);
  return { ...p, perms: (perms ?? []).map((x: { permission: string }) => x.permission), verified: verified === true } as Me;
});
export const can = (me: Me | null, perm: string) => !!me?.verified && (me.role === "superadmin" || me.perms.includes(perm));
export const isStaff = (me: Me | null) => !!me && STAFF.includes(me.role);
export async function requireUser(back = "/mi-cuenta") {
  const me = await getMe(); if (!me) redirect(`/ingresar?volver=${encodeURIComponent(back)}`);
  if (back.startsWith("/admin") && isStaff(me) && !me.verified) redirect("/verificacion"); // la base ya niega todo: esto solo muestra el paso que falta
  return me;
}
/** Primera barrera en páginas de administración; la definitiva es RLS + require_perm() en PostgreSQL. */
export async function requirePerm(perm: string) { const me = await requireUser("/admin"); if (!can(me, perm)) redirect("/admin/sin-permiso"); return me; }
