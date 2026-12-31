"use client";
import { Button } from "@/components/ui";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="grid min-h-[70dvh] place-items-center px-6 text-center"><div><h1 className="text-3xl font-extrabold">Algo no salió bien</h1><p className="mt-3 text-soft">No pudimos cargar esta página. Intenta nuevamente en unos segundos.</p><Button className="mt-6" onClick={reset}>Reintentar</Button></div></main>;
}
