import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarRange, Clock3, ThermometerSun } from "lucide-react";
import { Button } from "@/components/ui";
import { waLink, type Contact } from "@/lib/contact";
import { seasonAsk, type SeasonData } from "@/lib/season";
import { clp, cn, fmtLong } from "@/lib/utils";
import { Reveal } from "./reveal";
import { SummerCourses } from "./summer-courses";

const dayMonth = (d: string) => fmtLong(d).replace(/^[^,]+, /, "");
export const seasonDates = (s: { starts_on: string | null; ends_on: string | null }) => (s.starts_on && s.ends_on ? `Del ${dayMonth(s.starts_on)} al ${dayMonth(s.ends_on)}` : null);

/** Cursos de temporada: principal atractivo de la portada. Todo (precios, horarios, cupos, fechas) viene de la base. */
export function SummerSection({ season: s, contact, page, className }: { season: SeasonData; contact: Contact; page?: boolean; className?: string }) {
  const H = page ? "h1" : "h2", dates = seasonDates(s), ages = s.courses.map((c) => c.activity.min_age).filter((x): x is number => x !== null), from = ages.length ? Math.min(...ages) : null;
  return (
    <section id="verano" aria-labelledby="titulo-verano" className={cn("relative isolate scroll-mt-20 overflow-hidden bg-linear-to-b from-white via-foam to-foam", className)}>
      <svg viewBox="0 0 1600 120" preserveAspectRatio="none" className="drift absolute left-0 top-[41rem] -z-10 h-44 w-[112%] lg:top-[29rem]" aria-hidden><defs><linearGradient id="onda-verano" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#00B4D8" stopOpacity=".16" /><stop offset="1" stopColor="#00B4D8" stopOpacity="0" /></linearGradient></defs><path d="M0 60c133-50 267-50 400 0s267 50 400 0 267-50 400 0 267 50 400 0v60H0Z" fill="url(#onda-verano)" /><path d="M0 84c133-40 267-40 400 0s267 40 400 0 267-40 400 0 267 40 400 0v36H0Z" fill="url(#onda-verano)" /></svg>
      <div className={cn("wrap pb-20 pt-16 sm:pb-24 sm:pt-20", page && "pt-10 sm:pt-14")}>
        <div className="grid items-center gap-10 [&>*]:min-w-0 lg:grid-cols-[1.08fr_1fr] lg:gap-14">
          <Reveal>
            <p className="inline-flex items-center gap-2.5 rounded-full bg-sun py-1.5 pl-1.5 pr-4 text-[13px] font-extrabold uppercase tracking-wide text-navy shadow-[0_10px_24px_-10px_rgb(255_199_44/.9)] sm:text-sm"><span className="grid size-7 place-items-center rounded-full bg-navy text-[15px] leading-none" aria-hidden>☀️</span>Temporada de {s.name}</p>
            <H id="titulo-verano" className="display mt-5 text-[2.75rem] sm:text-6xl lg:text-[4.1rem]">¡Este verano <span className="relative inline-block whitespace-nowrap">aprende<svg viewBox="0 0 220 16" preserveAspectRatio="none" className="absolute -bottom-3 left-0 max-[359px]:-bottom-1.5 h-2.5 w-full sm:-bottom-4 sm:h-3" aria-hidden><path d="M4 9c18-8 35-8 53 0s35 8 53 0 35-8 53 0 35 8 53 0" fill="none" stroke="#FFC72C" strokeWidth="6" strokeLinecap="round" /></svg></span> a nadar!</H>
            <p className="mt-8 max-w-xl text-lg text-soft sm:text-xl">Desde tu primer contacto con el agua hasta tus primeras brazadas. Aprende, disfruta y gana confianza junto a nuestros profesores en PRONATACIÓN Pioneros Lautaro.</p>
            <ul className="mt-7 flex flex-wrap gap-x-7 gap-y-3 font-bold text-navy">{([[Clock3, "Clases de 50 minutos"], [CalendarRange, dates ?? "Lunes a viernes"], [ThermometerSun, "Piscina techada y temperada"]] as const).map(([I, t]) => <li key={t} className="flex items-center gap-2.5"><I className="size-5 shrink-0 text-sport" />{t}</li>)}</ul>
          </Reveal>
          <Reveal delay={120} className="relative w-full">
            <svg viewBox="0 0 200 200" className="pointer-events-none absolute -right-3 -top-9 z-10 size-28 drop-shadow-[0_10px_18px_rgb(6_43_73/.28)] sm:-right-4 sm:-top-14 sm:size-40 lg:-top-12 xl:-right-8" aria-hidden><g className="sun-turn" fill="#FFC72C">{Array.from({ length: 12 }, (_, i) => <rect key={i} x="95" y="4" width="10" height="26" rx="5" transform={`rotate(${i * 30} 100 100)`} />)}</g><circle cx="100" cy="100" r="58" fill="#FFC72C" /></svg>
            <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] bg-navy shadow-lift sm:max-lg:aspect-[16/9]"><Image src="/img/verano.jpg" alt="Profesor de Pronatación guía a dos niños que practican con tabla en la piscina" fill sizes="(min-width:1024px) 560px, 100vw" className="object-cover" priority={page} />
              <svg viewBox="0 0 600 70" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px h-14 w-full" aria-hidden><path d="M0 34c75-30 150-30 225 0s150 30 225 0 110-26 150-14v50H0Z" fill="#00B4D8" opacity=".55" /><path d="M0 50c75-24 150-24 225 0s150 24 225 0 110-20 150-10v30H0Z" fill="#EAF8FC" /></svg></div>
            {from !== null && <p className="absolute -left-2 bottom-3 rounded-2xl bg-white px-5 py-3 shadow-lift sm:bottom-6 lg:-left-5"><strong className="block text-xl font-extrabold tracking-tight text-navy">Desde los {from} años</strong><span className="text-sm text-soft">{s.courses.filter((c) => c.activity.min_age !== null).map((c) => `${c.activity.season === "grupal" ? "Grupal" : "Personalizado"} ${c.activity.min_age}+`).join(" · ")}</span></p>}
          </Reveal>
        </div>
        <SummerCourses courses={s.courses} ask={waLink(contact, seasonAsk(s.name))} />
      </div>
    </section>
  );
}

/** Aviso breve hacia los cursos de temporada, para no repetir sus precios en otras páginas. */
export function SummerBanner({ season: s, className }: { season: SeasonData; className?: string }) {
  const price = Math.min(...s.courses.flatMap((c) => c.plans.map((p) => p.price))), text = s.courses.filter((c) => c.activity.min_age !== null).map((c) => `${c.activity.season === "grupal" ? "en grupo" : "personalizado"}${c.activity.min_age ? ` desde los ${c.activity.min_age} años` : ""}`).join(" o ");
  return (
    <aside className={cn("relative isolate overflow-hidden rounded-3xl bg-linear-to-r from-navy to-sport p-6 text-white sm:p-8", className)}>
      <svg viewBox="0 0 200 200" className="absolute -right-12 -top-16 -z-10 size-52" aria-hidden><circle cx="100" cy="100" r="62" fill="#FFC72C" opacity=".95" /><circle cx="100" cy="100" r="88" fill="#FFC72C" opacity=".18" /></svg>
      <svg viewBox="0 0 1200 60" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 -z-10 h-8 w-full" aria-hidden><path d="M0 30c100-26 200-26 300 0s200 26 300 0 200-26 300 0 200 26 300 0v30H0Z" fill="#00B4D8" opacity=".35" /></svg>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5"><div className="min-w-0 flex-1 basis-72 pr-16 sm:pr-0"><h2 className="text-2xl font-extrabold text-white sm:text-3xl">Cursos de {s.name.toLowerCase()}</h2><p className="mt-1.5 text-white/85">Aprende a nadar {text}. Clases desde {clp(price)}.</p></div>
        <Button asChild variant="aqua" size="lg" className="sm:mr-40"><Link href="/cursos-de-verano">Ver cursos de verano<ArrowRight /></Link></Button></div>
    </aside>
  );
}
