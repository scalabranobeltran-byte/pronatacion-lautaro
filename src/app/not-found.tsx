import Link from "next/link";
import { Button } from "@/components/ui";
export default function NotFound() {
  return <main className="grid min-h-dvh place-items-center bg-navy px-6 text-center text-white"><div><p className="text-aqua font-bold">Error 404</p><h1 className="display mt-2 text-5xl text-white">Este carril no existe</h1><p className="mx-auto mt-4 max-w-md text-white/75">La página que buscas cambió de lugar o el enlace está incompleto.</p><Button asChild variant="aqua" size="lg" className="mt-8"><Link href="/">Volver al inicio</Link></Button></div></main>;
}
