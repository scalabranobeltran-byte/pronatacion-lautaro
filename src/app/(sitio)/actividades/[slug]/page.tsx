import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CourseCard, EvaluationNote, PageHead, PlanCard, SectionTitle, Timetable } from "@/components/site/blocks";
import { GearSection } from "@/components/site/gear";
import { LocationSection } from "@/components/site/location";
import { RentalRates } from "@/components/site/rental-rates";
import { SummerBanner } from "@/components/site/summer";
import { Alert, Button } from "@/components/ui";
import { getCatalog, getGear, getLocation, getSeason } from "@/lib/data";
import { todayCL } from "@/lib/utils";

type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { slug } = await params; const a = (await getCatalog()).activities.find((x) => x.slug === slug);
  return { title: a?.name, description: a?.description };
}
export default async function Page({ params }: P) {
  const { slug } = await params; const { activities, plans, schedules, courses, rates, settings } = await getCatalog();
  const a = activities.find((x) => x.slug === slug); if (!a) notFound(); if (a.season) redirect("/cursos-de-verano");
  const intensive = a.slug === "cursos-intensivos", [gear, season] = await Promise.all([getGear(), intensive ? getSeason() : null]);
  const mine = plans.filter((p) => p.activity_id === a.id), cs = courses.filter((c) => c.activity_id === a.id && c.end_date >= todayCL());
  return <><PageHead title={a.name} image={a.image}><p>{a.description}</p>{(a.min_age || a.requires_evaluation) && <p className="mt-3 text-base font-bold text-aqua">{a.min_age ? `Desde los ${a.min_age} años` : ""}{a.requires_evaluation ? " · Requiere evaluación previa" : ""}</p>}
      <Button asChild variant="aqua" size="lg" className="mt-7"><Link href={a.bookable ? `/reservar?actividad=${a.slug}` : "/arriendo"}>{a.bookable ? "Reservar ahora" : "Solicitar carriles"}</Link></Button></PageHead>
    <div className="wrap space-y-16 py-16">
      {season && <SummerBanner season={season} />}
      {!a.enrollment_open && <Alert tone="orange">Las inscripciones de esta actividad están cerradas por temporada. Escríbenos para enterarte de la próxima apertura.</Alert>}
      {a.requires_evaluation && <EvaluationNote />}
      {cs.length > 0 && <section><SectionTitle title="Próximos cursos" /><div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{cs.map((c) => <CourseCard key={c.id} c={c} slug={a.slug} />)}</div></section>}
      {a.bookable ? <section><SectionTitle title="Planes y valores" /><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{mine.map((p) => <PlanCard key={p.id} p={p} slug={a.slug} disabled={!a.enrollment_open || (p.kind === "curso" && !cs.some((c) => c.enrollment_open))} />)}</div>{mine.some((p) => p.kind === "curso") && !cs.length && <p className="mt-4 text-soft">Los cursos intensivos se habilitan durante periodos específicos de inscripción.</p>}</section>
        : <section><SectionTitle title="Valores de arriendo">Sesiones de 1 hora, valores por carril.</SectionTitle><RentalRates rates={rates} note={settings.rental_rate_note} /></section>}
      {schedules.some((s) => s.activity_id === a.id && !s.course_id) && <section><SectionTitle title="Horarios">Los cupos son limitados. Reserva antes de asistir.</SectionTitle><Timetable items={schedules.filter((s) => s.activity_id === a.id)} /></section>}
    </div><GearSection gear={gear} />{intensive && <LocationSection {...await getLocation()} />}</>;
}
