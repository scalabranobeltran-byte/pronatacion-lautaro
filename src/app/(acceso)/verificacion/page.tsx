import { redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { TwoStep } from "@/components/site/two-step";
import { isStaff, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
export const metadata = { title: "Verificación en dos pasos", robots: { index: false } };
/** Segundo paso para entrar al panel: un código de la aplicación del teléfono. */
export default async function Page() {
  const me = await requireUser("/verificacion"); if (!isStaff(me)) redirect("/mi-cuenta"); if (me.verified) redirect("/admin");
  const { data } = await (await createClient()).auth.mfa.listFactors(), factor = data?.totp[0]?.id ?? null;
  return <><h1 className="display mb-2 text-4xl">{factor ? "Segundo paso" : "Protege tu acceso"}</h1>
    <p className="mb-7 text-soft">{factor ? "Abre la aplicación de códigos de tu teléfono y escribe los 6 números de Pronatación." : "El panel guarda datos de clientes y pagos. Desde ahora entras con tu contraseña y un código de tu teléfono: así, aunque alguien descubra tu contraseña, no puede entrar."}</p>
    <TwoStep factor={factor} />
    <form action={signOut} className="mt-6"><button className="text-sm font-bold text-sport">Salir y usar otra cuenta</button></form></>;
}
