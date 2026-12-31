import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Me } from "./types";

export const getMe = cache(async (): Promise<Me | null> => {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data: p } = await sb.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (!p?.active) return null;
  const { data: perms } = await sb.from("role_permissions").select("permission").eq("role", p.role);
  return { ...p, perms: (perms ?? []).map((x: { permission: string }) => x.permission) } as Me;
});
export const can = (me: Me | null, perm: string) => !!me && (me.role === "superadmin" || me.perms.includes(perm));
export const isStaff = (me: Me | null) => !!me && ["superadmin", "admin", "recepcion", "profesor"].includes(me.role);
export async function requireUser(back = "/mi-cuenta") { const me = await getMe(); if (!me) redirect(`/ingresar?volver=${encodeURIComponent(back)}`); return me; }
/** Primera barrera en páginas de administración; la definitiva es RLS + require_perm() en PostgreSQL. */
export async function requirePerm(perm: string) { const me = await requireUser("/admin"); if (!can(me, perm)) redirect("/admin/sin-permiso"); return me; }
