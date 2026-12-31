import { NewPasswordForm } from "@/components/site/forms";
export const metadata = { title: "Nueva contraseña" };
export default function Page() { return <><h1 className="display mb-2 text-4xl">Nueva contraseña</h1><p className="mb-7 text-soft">Elige una que no uses en otros sitios.</p><NewPasswordForm /></>; }
