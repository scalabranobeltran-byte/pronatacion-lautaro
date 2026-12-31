import Link from "next/link";
import { LoginForm } from "@/components/site/forms";
import { Alert } from "@/components/ui";
export const metadata = { title: "Ingresar" };
export default async function Page({ searchParams }: { searchParams: Promise<{ volver?: string; aviso?: string }> }) {
  const { volver, aviso } = await searchParams;
  return <><h1 className="display mb-2 text-4xl">Hola de nuevo</h1><p className="mb-7 text-soft">Ingresa para ver tus reservas, tu plan y tu código QR.</p>{aviso === "enlace" && <Alert tone="orange" className="mb-5">El enlace venció o ya fue utilizado. Ingresa o solicita uno nuevo.</Alert>}<LoginForm back={volver} />
    <p className="mt-5 flex justify-between text-sm font-bold text-sport"><Link href="/recuperar">Olvidé mi contraseña</Link><Link href="/registro">Crear una cuenta</Link></p></>;
}
