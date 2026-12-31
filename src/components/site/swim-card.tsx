import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Clock, Tag, Users } from "lucide-react";
import { Button } from "@/components/ui";
import { waLink, type Contact } from "@/lib/contact";
import { passes, SWIM } from "@/lib/swim";
import { clp, cn, todayCL } from "@/lib/utils";
import type { SwimToday } from "@/lib/data";
import type { Activity, Plan } from "@/lib/types";
import { WhatsAppIcon } from "./icons";

export const swimHref = (o: Record<string, string> = {}) => `/reservar?${new URLSearchParams({ actividad: SWIM, ...o })}`;
/** Tarjeta destacada de nado libre. La disponibilidad de hoy se muestra solo si quedan cupos reales. */
export function SwimCard({ a, plans, today, className }: { a: Activity; plans: Plan[]; today: SwimToday; className?: string }) {
  const { one, two } = passes(plans, a.id); if (!one) return null; const day = todayCL(), min = Math.min(one.price, two?.price ?? one.price);
  return (
    <article aria-labelledby="t-nado-libre" className={cn("grid overflow-hidden rounded-3xl bg-navy text-white shadow-lift lg:grid-cols-[1.3fr_1fr]", className)}>
      <div className="relative min-h-60 overflow-hidden sm:min-h-80 lg:min-h-[27rem]"><Image src="/img/carriles.jpg" alt="Carriles de la piscina de Pronatación" fill sizes="(min-width:1024px) 700px, 100vw" className="object-cover object-[50%_78%]" /><div className="absolute inset-0 bg-linear-to-t from-navy via-navy/10 to-transparent lg:bg-linear-to-l" /></div>
      <div className="relative -mt-16 flex flex-col justify-center p-6 sm:p-9 lg:mt-0 lg:pl-4">
        <h3 id="t-nado-libre" className="display text-4xl text-white sm:text-5xl">{a.name}</h3><p className="mt-3 text-white/85">{a.tagline}. Reserva solo las horas que vas a nadar.</p>
        <ul className="mt-5 flex flex-wrap gap-2 text-[15px] font-bold">{([[Tag, <>Desde {clp(min)}</>], [Clock, two ? "1 o 2 horas" : "1 hora"], [Users, "Individual o en grupo"]] as const).map(([I, t], i) => <li key={i} className="flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-2"><I className="size-4 text-aqua" />{t}</li>)}</ul>
        {today.slots.length > 0 && <div className="mt-6"><p className="flex items-center gap-2 font-bold"><span className="size-2.5 rounded-full bg-[#3DDC9B]" />Hoy quedan cupos en {today.slots.length === 1 ? "1 horario" : `${today.slots.length} horarios`}</p><ul className="mt-2.5 grid grid-cols-3 gap-2">{today.slots.slice(0, 3).map((s) => <li key={s.start}><Link href={swimHref({ fecha: day, hora: s.start })} aria-label={`Reservar hoy a las ${s.start}, ${s.remaining} cupos`} className="block rounded-2xl border border-white/25 px-2 py-2.5 text-center transition hover:border-aqua hover:bg-white/10"><strong className="block text-lg leading-tight">{s.start}</strong><span className="text-[13px] text-white/80">{s.remaining} {s.remaining === 1 ? "cupo" : "cupos"}</span></Link></li>)}</ul></div>}
        <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3"><Button asChild variant="aqua" size="lg" className="max-sm:w-full"><Link href={swimHref()}>Reservar ahora<ArrowRight /></Link></Button><Link href={`/actividades/${a.slug}`} className="inline-flex min-h-11 items-center font-bold text-white underline decoration-aqua decoration-2 underline-offset-[6px] max-sm:mx-auto">Ver horarios y planes</Link></div>
      </div>
    </article>
  );
}
/** Completa la última fila del catálogo cuando queda un espacio. */
export const HelpCard = ({ contact }: { contact: Contact }) => (
  <aside className="flex flex-col justify-center rounded-3xl border border-[#BFE7F2] bg-foam p-7 sm:p-8"><h3 className="text-2xl font-extrabold">¿No sabes cuál elegir?</h3><p className="mt-2 text-soft">Cuéntanos qué buscas y te orientamos según tu edad y tu nivel de nado.</p><Button asChild size="lg" className="mt-6 self-start bg-[#157F3F] shadow-none hover:bg-[#106732]"><a href={waLink(contact, "Hola, quiero orientación para elegir una actividad.")} target="_blank" rel="noopener"><WhatsAppIcon />Pedir orientación</a></Button></aside>
);
