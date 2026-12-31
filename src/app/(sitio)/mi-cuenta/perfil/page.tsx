import Link from "next/link";
import { MembershipForm, ProfileForm } from "@/components/account/forms";
import { Card, StatusBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Row } from "@/lib/types";
export default async function Page() {
  const me = await requireUser(); const sb = await createClient(); const { data } = await sb.from("v_org_members").select("*").eq("user_id", me.id);
  return <div className="grid gap-6 lg:grid-cols-2"><Card className="p-6 sm:p-8"><h2 className="mb-1 text-xl font-extrabold">Mis datos</h2><p className="mb-5 text-soft">{me.email}</p><ProfileForm me={me} /><p className="mt-4 text-sm"><Link href="/recuperar" className="font-bold text-sport">Cambiar contraseña</Link></p></Card>
    <Card className="h-fit p-6 sm:p-8" id="convenio"><h2 className="mb-1 text-xl font-extrabold">Convenio</h2>{data?.length ? <ul className="mt-3 divide-y">{data.map((m: Row) => <li key={m.id} className="flex items-center justify-between py-3"><strong>{m.organization}</strong><StatusBadge status={m.status} /></li>)}</ul> : <><p className="mb-5 text-soft">Si tu organización tiene convenio, solicita la validación para acceder a sus tarifas.</p><MembershipForm rut={me.rut} /></>}</Card></div>;
}
