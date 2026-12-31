import { listText, type Gear } from "@/lib/gear";
import { cn } from "@/lib/utils";
import { GearArt } from "./gear-art";
import { Reveal } from "./reveal";

const Badge = ({ className }: { className?: string }) => <span className={cn("inline-block whitespace-nowrap rounded-full bg-navy px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white", className)}>Uso obligatorio</span>;
const Also = ({ gear, className }: { gear: Gear; className?: string }) => (gear.also.length ? <p className={cn("text-soft", className)}>Trae también {listText(gear.also)}.</p> : null);

/** Sección completa: portada, cursos de verano y detalle de actividades. */
export function GearSection({ gear, className }: { gear: Gear; className?: string }) {
  if (!gear.items.length) return null; const n = gear.items.length;
  return (
    <section id="implementos" aria-labelledby="titulo-implementos" className={cn("relative isolate scroll-mt-20 overflow-hidden bg-foam", className)}>
      <svg viewBox="0 0 1440 90" preserveAspectRatio="none" className="absolute inset-x-0 top-0 -z-10 h-10 w-full sm:h-16" aria-hidden><path d="M0 0h1440v38c-180 44-330 44-520 12S560 6 380 40 90 84 0 52Z" fill="#fff" /></svg>
      <div className="wrap py-20 sm:py-24">
        <Reveal className="mx-auto max-w-2xl text-center"><h2 id="titulo-implementos" className="display text-3xl sm:text-[2.6rem]">{gear.title}</h2>{gear.subtitle && <p className="mt-4 text-lg text-soft">{gear.subtitle}</p>}</Reveal>
        <ul className={cn("mt-10 grid gap-4 sm:gap-5", n === 1 ? "mx-auto max-w-sm" : n === 2 || n === 4 ? "sm:grid-cols-2" : "md:grid-cols-3", n === 4 && "lg:grid-cols-4")}>{gear.items.map((i, k) => <li key={k} className="contents"><Reveal delay={k * 110} className="h-full">
          <article className="gear-card flex h-full items-center gap-4 rounded-3xl border border-[#CFEAF3] bg-white p-4 shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-5 md:flex-col md:items-stretch md:p-6 md:text-center">
            <span className="relative grid w-[42%] shrink-0 place-items-center overflow-hidden rounded-2xl bg-linear-to-b from-foam to-[#D3F1F9] md:w-full"><svg viewBox="0 0 300 40" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-1/4 w-full" aria-hidden><path d="M0 16c40-20 70-20 110 0s70 20 110 0 60-16 80-6v30H0Z" fill="#fff" opacity=".6" /></svg><GearArt icon={i.icon} className="relative w-full p-1.5 md:max-w-[19rem] md:p-4" /></span>
            <span className="min-w-0 md:mt-5"><Badge className="max-sm:px-2.5 max-sm:text-[10px]" /><h3 className="mt-2.5 text-lg font-extrabold leading-snug sm:text-xl">{i.name}</h3>{i.text && <p className="mt-1 text-[15px] leading-snug text-soft md:mt-1.5 md:leading-normal">{i.text}</p>}</span>
          </article></Reveal></li>)}</ul>
        <Reveal className="mt-9 text-center">{gear.closing && <p className="text-xl font-extrabold tracking-tight text-navy sm:text-2xl">{gear.closing}</p>}<Also gear={gear} className="mt-2" /></Reveal>
      </div>
    </section>
  );
}
/** Versión breve para la reserva y su confirmación. */
export function GearCard({ gear, className, children }: { gear: Gear; className?: string; children?: React.ReactNode }) {
  if (!gear.items.length) return null;
  return (
    <section aria-labelledby="titulo-implementos" className={cn("overflow-hidden rounded-3xl border border-[#CFEAF3] bg-white shadow-card", className)}>
      <div className="bg-linear-to-b from-foam to-white p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"><h2 id="titulo-implementos" className="text-xl font-extrabold sm:text-2xl">{gear.title}</h2><Badge /></div>
        <ul className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-3">{gear.items.map((i, k) => <li key={k} className="gear-card text-center"><span className="grid place-items-center rounded-2xl bg-linear-to-b from-foam to-[#D3F1F9]"><GearArt icon={i.icon} className="w-full max-w-44 p-1.5 sm:p-3" /></span><p className="mt-2.5 text-sm font-extrabold leading-tight text-navy sm:text-base">{i.name}</p>{i.text && <p className="mt-1 text-sm leading-snug text-soft max-sm:hidden">{i.text}</p>}</li>)}</ul>
        <Also gear={gear} className="mt-5 text-sm" />{gear.closing && !children && <p className="mt-3 font-extrabold text-navy">{gear.closing}</p>}
      </div>{children}
    </section>
  );
}
