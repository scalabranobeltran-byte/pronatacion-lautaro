import type { Metadata } from "next";
import Image from "next/image";
import { PageHead, PlanCard, SectionTitle } from "@/components/site/blocks";
import { RentalRates } from "@/components/site/rental-rates";
import { SummerBanner } from "@/components/site/summer";
import { getCatalog, getSeason } from "@/lib/data";
export const metadata: Metadata = { title: "Planes y valores" };
export default async function Page() {
  const [{ activities: all, plans, rates, settings }, season] = await Promise.all([getCatalog(), getSeason()]), activities = all.filter((a) => !a.season);
  return <><PageHead title="Planes y valores">Precios en pesos chilenos. Los planes de horario fijo están sujetos a disponibilidad.{settings.onsite_pay && " Paga por transferencia o, en el centro, con débito o crédito."}</PageHead>
    <nav aria-label="Actividades" className="sticky top-[4.5rem] z-30 border-b bg-white"><div className="wrap no-bar flex gap-2 overflow-x-auto py-3">{activities.map((a) => <a key={a.id} href={`#${a.slug}`} className="shrink-0 rounded-full border px-4 py-2 text-sm font-bold text-navy hover:bg-mist">{a.name}</a>)}</div></nav>
    <div className="wrap space-y-16 py-14">{season && <SummerBanner season={season} />}{activities.map((a) => ({ a, own: plans.filter((p) => p.activity_id === a.id) })).map(({ a, own }) => <section key={a.id} id={a.slug} className="scroll-mt-36"><SectionTitle title={a.name}>{a.tagline}</SectionTitle>{a.bookable ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{own.length < 4 && <div className={`relative hidden min-h-56 overflow-hidden rounded-2xl lg:block ${["", "lg:col-span-3", "lg:col-span-2", ""][own.length]}`}><Image src={a.image} alt="" fill sizes="(min-width:1024px) 60vw, 1px" className="object-cover object-[50%_72%]" /></div>}{own.map((p) => <PlanCard key={p.id} p={p} slug={a.slug} disabled={!a.enrollment_open} />)}</div> : <RentalRates rates={rates} note={settings.rental_rate_note} />}</section>)}</div></>;
}
