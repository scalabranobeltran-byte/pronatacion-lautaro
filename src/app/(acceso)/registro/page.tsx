import Link from "next/link";
import { RegisterForm } from "@/components/site/forms";
export const metadata = { title: "Crear cuenta" };
export default function Page() { return <><h1 className="display mb-2 text-4xl">Crea tu cuenta</h1><p className="mb-7 text-soft">Para inscribir a tu familia, renovar planes y tener tu QR siempre a mano.</p><RegisterForm /><p className="mt-5 text-sm">¿Ya tienes cuenta? <Link className="font-bold text-sport" href="/ingresar">Ingresar</Link></p></>; }
