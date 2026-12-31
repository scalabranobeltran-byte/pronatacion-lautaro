import { LogOut } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { AccountNav } from "@/components/account/nav";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
export const metadata = { title: "Mi Pronatación" };
export default async function Layout({ children }: { children: React.ReactNode }) {
  const me = await requireUser(); const sb = await createClient(); await sb.rpc("link_my_records");
  const { data } = await sb.from("v_org_members").select("id").eq("user_id", me.id).eq("is_manager", true).eq("status", "validado");
  return <div className="min-h-[70dvh] bg-mist pb-24"><div className="bg-navy text-white"><div className="wrap pt-8"><div className="mb-5 flex items-end justify-between gap-4"><div><p className="font-bold text-aqua">Mi Pronatación</p><h1 className="display mt-1 text-3xl text-white sm:text-4xl">Hola, {me.full_name.split(" ")[0] || "bienvenido/a"}</h1></div><form action={signOut}><button className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-white/75 hover:bg-white/10 hover:text-white"><LogOut className="size-4" />Salir</button></form></div><AccountNav org={!!data?.length} /></div></div><div className="wrap py-8">{children}</div></div>;
}
