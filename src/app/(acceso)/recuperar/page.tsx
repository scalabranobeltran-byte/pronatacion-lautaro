import Link from "next/link";
import { ResetForm } from "@/components/site/forms";
export const metadata = { title: "Recuperar contraseña" };
export default function Page() { return <><h1 className="display mb-2 text-4xl">Recupera tu acceso</h1><p className="mb-7 text-soft">Te enviaremos un enlace para crear una nueva contraseña.</p><ResetForm /><p className="mt-5 text-sm font-bold text-sport"><Link href="/ingresar">Volver a ingresar</Link></p></>; }
