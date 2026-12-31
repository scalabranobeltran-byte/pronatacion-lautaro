import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, ClipboardCheck, Clock, Lock } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { clp, cn, DOW, DOW_LONG, fmtDate, hm } from "@/lib/utils";
import type { Activity, Course, Plan, Schedule } from "@/lib/types";

export function PageHead({ title, children, image }: { title: string; children?: React.ReactNode; image?: string }) {
  return (
    <section className="relative overflow-hidden bg-navy text-white">
      {image && <><Image src={image} alt="" fill priority sizes="100vw" className="object-cover object-[50%_65%]" /><div className="absolute inset-0 bg-linear-to-r from-navy via-navy/75 to-navy/20" /></>}
      <div className="wrap relative py-14 sm:py-20"><h1 className="display max-w-3xl text-4xl text-white sm:text-6xl">{title}</h1>{children && <div className="mt-4 max-w-2xl text-lg text-white/80">{children}</div>}</div>
    </section>
  );
}
export const SectionTitle = ({ title, children, className }: { title: string; children?: React.ReactNode; className?: string }) => (
  <div className={cn("mb-8 max-w-2xl", className)}><h2 className="display text-3xl sm:text-[2.6rem]">{title}</h2>{children && <p className="mt-3 text-lg text-soft">{children}</p>}</div>
);

export function ActivityCard({ a, plans }: { a: Activity; plans: Plan[] }) {
  const from = plans.length ? Math.min(...plans.map((p) => p.price)) : null;
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-3xl border bg-white shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-lift">
      <div className="relative aspect-[4/3] overflow-hidden bg-navy">
        <Image src={a.image} alt={`${a.name} en Pronatación`} fill sizes="(min-width:1024px) 400px, (min-width:640px) 50vw, 100vw" className="object-cover object-[50%_70%] transition duration-700 group-hover:scale-[1.04]" />
        <div className="absolute left-4 top-4 flex flex-wrap gap-2">{!a.enrollment_open && <Badge tone="gray">Inscripciones cerradas</Badge>}{a.requires_evaluation && <Badge>Con evaluación previa</Badge>}</div>
      </div>
      <div className="flex grow flex-col p-6">
        <h3 className="text-[1.4rem] font-extrabold"><Link href={`/actividades/${a.slug}`} className="after:absolute after:inset-0">{a.name}</Link></h3>
        <p className="mt-1.5 grow text-[15px] text-soft">{a.description}</p>
        <div className="mt-6 flex items-end justify-between gap-3">
          <p className="text-sm text-soft">{a.bookable ? from !== null && <>Desde <strong className="block text-2xl font-extrabold leading-tight tracking-tight text-navy">{clp(from)}</strong></> : "Solicitud para grupos"}</p>
          <Button asChild className="relative z-10"><Link href={a.bookable ? `/reservar?actividad=${a.slug}` : "/arriendo"}>{a.bookable ? "Reservar" : "Solicitar"}<ArrowRight /></Link></Button>
        </div>
      </div>
    </article>
  );
}

const unit: Record<string, string> = { pase: "por persona", mensual: "al mes", paquete: "por el plan", curso: "por curso", evento: "" };
export function PlanCard({ p, slug, disabled }: { p: Plan; slug: string; disabled?: boolean }) {
  const top = p.code === "NL-PRO";
  return (
    <Card className={cn("flex flex-col p-6", top && "border-navy bg-navy text-white")}>
      <h3 className={cn("flex items-start justify-between gap-2 text-lg font-extrabold", top && "text-white")}>{p.name.replace(" · ", "\u00a0· ")}{p.convenio_only && <Lock className="mt-1.5 size-4 shrink-0 text-soft" aria-label="Exclusivo convenio" />}</h3>
      <p className={cn("mt-1 grow text-[15px]", top ? "text-white/75" : "text-soft")}>{p.description}</p>
      {p.highlight && <div className="mt-5"><Badge className={top ? "bg-aqua text-navy" : ""}>{p.highlight}</Badge></div>}
      <p className={p.highlight ? "mt-1.5" : "mt-5"}><span className={cn("text-[2rem] font-extrabold tracking-tight", top ? "text-white" : "text-navy")}>{clp(p.price)}</span> <span className={cn("text-sm", top ? "text-white/70" : "text-soft")}>{unit[p.kind]}</span></p>
      {disabled ? <Button disabled variant="outline" className="mt-5 w-full">Inscripciones cerradas</Button> : <Button asChild variant={top ? "aqua" : "outline"} className="mt-5 w-full"><Link href={`/reservar?actividad=${slug}&plan=${p.code}`}>Elegir plan</Link></Button>}
    </Card>
  );
}
export function CourseCard({ c, slug }: { c: Course; slug: string }) {
  const promo = c.promo_price !== null && (!c.promo_until || c.promo_until >= new Date().toISOString().slice(0, 10));
  return (
    <Card className="flex flex-col p-6"><div className="flex gap-2">{c.level && <Badge>{c.level}</Badge>}{promo && <Badge tone="orange">Precio promocional</Badge>}</div>
      <h3 className="mt-3 text-lg font-extrabold">{c.name}</h3><p className="mt-1 grow text-soft">{c.description}</p>
      <p className="mt-4 text-sm font-semibold text-navy">{fmtDate(c.start_date)} al {fmtDate(c.end_date)} · {c.weekdays.map((d) => DOW[d]).join(", ")}<br />{hm(c.start_time)} – {hm(c.end_time)}{c.min_age ? ` · desde ${c.min_age} años` : ""}</p>
      <p className="mt-4 text-[2rem] font-extrabold tracking-tight text-navy">{clp(promo ? c.promo_price : c.price)} {promo && <s className="text-base font-semibold text-soft">{clp(c.price)}</s>}</p>
      {c.enrollment_open ? <Button asChild className="mt-4"><Link href={`/reservar?actividad=${slug}&curso=${c.id}`}>Inscribirme</Link></Button> : <Button disabled variant="outline" className="mt-4">Inscripciones cerradas</Button>}</Card>
  );
}
const plural = (d: number) => DOW_LONG[d] + (d >= 6 ? "s" : "");
export function daysLabel(s: Pick<Schedule, "weekdays" | "on_holidays" | "week_of_month">) {
  const d = [...s.weekdays].sort(), run = d.length > 2 && d.every((x, i) => !i || x === d[i - 1] + 1);
  if (s.week_of_month === 1) return `Primer ${d.map((x) => DOW_LONG[x].toLowerCase()).join(" o ")} del mes${s.on_holidays ? " y festivos" : ""}`;
  const parts = [...(run ? [`${DOW_LONG[d[0]]} a ${DOW_LONG[d.at(-1)!].toLowerCase()}`] : d.map((x) => plural(x))), ...(s.on_holidays ? ["Festivos"] : [])].map((x, i) => (i ? x.toLowerCase() : x));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}` : (parts[0] ?? "");
}
/** Horario publicado. Los bloques sin nombre se juntan por día: si el sábado tiene más horas que el domingo, cada uno muestra su lista completa. */
export function Timetable({ items }: { items: Schedule[] }) {
  const own = items.filter((s) => !s.course_id), plain = own.filter((s) => !s.label && !s.week_of_month), at = (d: number) => plain.filter((s) => (d === 8 ? s.on_holidays : s.weekdays.includes(d))).sort((a, b) => (a.start_time < b.start_time ? -1 : 1)); // 8 = festivos
  const days = [1, 2, 3, 4, 5, 6, 7, 8].map((d) => ({ d, list: at(d) })).filter((x) => x.list.length), key = (x: { list: Schedule[] }) => x.list.map((s) => s.start_time + s.end_time).join();
  const groups: [string, string | null, Schedule[]][] = [
    ...Object.values(Object.groupBy(days, key)).map((g): [string, null, Schedule[]] => [daysLabel({ weekdays: g!.filter((x) => x.d < 8).map((x) => x.d), on_holidays: g!.some((x) => x.d === 8), week_of_month: null }), null, g![0].list]),
    ...Object.values(Object.groupBy(own.filter((s) => s.label || s.week_of_month), (s) => `${daysLabel(s)}|${s.label ?? ""}`)).map((l): [string, string | null, Schedule[]] => [daysLabel(l![0]), l![0].label, l!])];
  if (!groups.length) return null;
  return <div className="grid gap-4 md:grid-cols-2">{groups.map(([days, label, list]) => (
    <Card key={days + label} className="p-6"><h3 className="flex items-center gap-2 font-extrabold"><Clock className="size-5 text-sport" />{days}</h3>{label && <p className="mt-0.5 text-sm font-semibold text-sport">{label}</p>}
      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">{list.map((s) => <li key={s.id} className="rounded-xl bg-mist py-2.5 text-center text-sm font-bold text-navy">{hm(s.start_time)} – {hm(s.end_time)}</li>)}</ul></Card>))}</div>;
}
export const EvaluationNote = ({ cta = true }: { cta?: boolean }) => (
  <Card className="overflow-hidden border-navy bg-navy text-white"><div className="grid gap-6 p-6 sm:p-8 md:grid-cols-[1.2fr_1fr] md:items-center"><div><ClipboardCheck className="size-8 text-aqua" strokeWidth={1.6} /><h3 className="mt-3 text-2xl font-extrabold text-white">Primero, una evaluación previa</h3><p className="mt-2 text-white/75">Antes de contratar un plan revisamos el nivel de nado de cada alumno. Para integrarse debe contar con autonomía básica en el agua.</p>{cta && <Button asChild variant="aqua" className="mt-5"><Link href="/evaluacion">Solicitar evaluación</Link></Button>}</div>
    <ul className="space-y-3">{[["Flotar", "Mantenerse en el agua con seguridad."], ["Desplazarse", "Avanzar dentro de la piscina de forma autónoma."], ["Tener autonomía", "Dentro de la piscina."]].map(([t, d]) => <li key={t} className="flex gap-3 rounded-xl bg-white/8 p-4"><Check className="size-5 shrink-0 text-aqua" /><span><strong>{t}.</strong> <span className="text-white/75">{d}</span></span></li>)}</ul></div></Card>
);
