"use client";
import Link from "next/link";
import { ArrowRight, Check, User, Users } from "lucide-react";
import { useState } from "react";
import { STATE } from "@/components/booking/calendar";
import { Button } from "@/components/ui";
import { bestPlan, classesOf, isSet, perClass, savingOf, type SeasonCourse, type SeasonSlot } from "@/lib/season";
import type { Plan } from "@/lib/types";
import { clp, cn, fmtLong, hm } from "@/lib/utils";
import { WhatsAppIcon } from "./icons";
import { Reveal } from "./reveal";

type Kind = "grupal" | "personalizado";
const COPY = {
  grupal: { title: "Curso grupal", tab: "Grupal", text: "No necesitas conocimientos previos.", cta: "Quiero aprender a nadar", note: "Las clases se realizan de lunes a viernes en días hábiles consecutivos.", I: Users },
  personalizado: { title: "Curso personalizado", tab: "Personalizado", text: "Atención individual, acompañamiento personalizado y aprendizaje adaptado al ritmo de cada alumno.", cta: "Quiero una clase personalizada", note: "Las clases se realizan de lunes a viernes en días hábiles consecutivos.", I: User },
} as const;
const wa = { target: "_blank", rel: "noopener" } as const;
export const classLabel = (n: number) => `${n} ${n === 1 ? "clase" : "clases"}`;
const range = (s: Pick<SeasonSlot, "start_time" | "end_time">) => `${hm(s.start_time)}–${hm(s.end_time)}`;
const LOOK = { disponible: ["Disponible", STATE.disponible], ultimos: ["Últimos cupos", STATE.ultimos], agotado: ["Sin disponibilidad", STATE.cerrado], sin_configurar: ["Por confirmar", STATE.sin_configurar] } as const;

export function SummerCourses({ courses, ask }: { courses: SeasonCourse[]; ask: string }) {
  const [kind, setKind] = useState<Kind>(courses[0].activity.season!); const [time, setTime] = useState<string | null>(null);
  const [plan, setPlan] = useState<Record<string, string>>(() => Object.fromEntries(courses.map((c) => [c.activity.id, (bestPlan(c.plans) ?? c.plans[0]).id])));
  const planOf = (c: SeasonCourse) => c.plans.find((p) => p.id === plan[c.activity.id]) ?? c.plans[0], slotsOf = (c: SeasonCourse, p: Plan) => c.slots.filter((s) => s.plan_id === p.id);
  const cur = courses.find((c) => c.activity.season === kind) ?? courses[0], curPlan = planOf(cur), slots = slotsOf(cur, curPlan), ready = isSet(cur);
  const free = (s?: SeasonSlot) => !!s && (s.state === "disponible" || s.state === "ultimos"), slot = slots.find((s) => s.start_time === time), chosen = free(slot) ? slot : undefined;
  const href = (c: SeasonCourse, p: Plan, s?: SeasonSlot) => `/reservar?${new URLSearchParams({ actividad: c.activity.slug, plan: p.code, ...(s && { fecha: s.next_start!, hora: hm(s.start_time) }) })}`;
  const pick = (c: SeasonCourse, p: Plan) => { setPlan({ ...plan, [c.activity.id]: p.id }); setKind(c.activity.season!); };
  return <>
    <div className="mt-14 grid gap-6 [&>*]:min-w-0 lg:grid-cols-[1.12fr_1fr]">{courses.map((c, i) => {
      const k = c.activity.season!, t = COPY[k], dark = k === "personalizado", best = bestPlan(c.plans), sel = planOf(c), set = isSet(c), mine = kind === k ? slotsOf(c, sel).find((s) => s.start_time === time) : undefined;
      return <Reveal key={k} delay={i * 120} className="h-full"><article aria-labelledby={`curso-${k}`} className={cn("relative flex h-full flex-col overflow-hidden rounded-[2rem] shadow-lift", dark ? "bg-navy text-white" : "border-2 border-aqua/40 bg-white")}>
        <div className={cn("flex items-start gap-4 p-6 sm:p-8", !dark && "bg-linear-to-br from-sport to-aqua text-white")}><span className={cn("grid size-14 shrink-0 place-items-center rounded-2xl", dark ? "bg-aqua text-navy" : "bg-white/20")}><t.I className="size-7" strokeWidth={2.1} /></span>
          <div><h3 id={`curso-${k}`} className="text-[1.7rem] font-extrabold leading-tight text-white max-[379px]:text-2xl">{t.title}</h3>{c.activity.min_age !== null && <p className={cn("mt-0.5 text-lg font-bold", dark ? "text-aqua" : "text-white")}>Desde los {c.activity.min_age} años.</p>}</div></div>
        <div className={cn("flex flex-1 flex-col px-6 pb-6 max-[379px]:px-4 sm:px-8 sm:pb-8", !dark && "pt-6 sm:pt-7")}><p className={cn("text-[17px]", dark ? "text-white/80" : "font-semibold text-navy")}>{t.text}</p>
          <div role="radiogroup" aria-label={`Cantidad de clases, ${t.title.toLowerCase()}`} className="mt-6 flex flex-1 flex-col gap-3.5">{c.plans.map((p) => { const on = p.id === sel.id, n = classesOf(p), save = savingOf(p, c.plans), top = best?.id === p.id && c.plans.length > 2; return (
            <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => pick(c, p)} className={cn("relative flex w-full flex-1 items-center gap-3 rounded-2xl sm:gap-3.5 border-2 px-4 py-4 text-left transition max-[379px]:px-3 sm:px-5", top && "pt-6", dark ? (on ? "border-aqua bg-white/12" : "border-white/20 hover:border-white/45") : on ? "border-sport bg-foam" : "border-line hover:border-aqua")}>
              {top && <span className="absolute -top-3 left-4 rounded-full bg-sun px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-navy">Mejor precio por clase</span>}
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 max-[359px]:hidden", on ? (dark ? "border-aqua bg-aqua text-navy" : "border-sport bg-sport text-white") : dark ? "border-white/40" : "border-[#9FB2C3]")}>{on && <Check className="size-4" strokeWidth={3.2} />}</span>
              <span className="min-w-0 flex-1"><span className={cn("block text-lg font-extrabold leading-tight", dark ? "text-white" : "text-navy")}>{classLabel(n)}</span><span className={cn("block text-sm", dark ? "text-white/75" : "text-soft")}>de 50 minutos</span></span>
              <span className="shrink-0 text-right"><span className={cn("block text-[1.65rem] font-extrabold leading-tight tracking-tight sm:text-3xl", dark ? "text-white" : "text-navy")}>{clp(p.price)}</span><span className={cn("block text-sm", dark ? "text-white/75" : "text-soft")}>{clp(perClass(p))} por clase</span>{save > 0 && <span className={cn("mt-1.5 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[13px] font-extrabold sm:px-2.5", dark ? "bg-sun text-navy" : "bg-ok-bg text-ok")}>Ahorra {clp(save)}</span>}</span>
            </button>); })}</div>
          <p className={cn("mt-5 text-[15px]", dark ? "text-white/75" : "text-soft")}>{t.note}</p>
          <Button asChild size="lg" variant={dark ? "aqua" : "primary"} className="mt-5 h-auto min-h-14 w-full whitespace-normal px-4 py-3 text-center text-[17px]">{set ? <Link href={href(c, sel, free(mine) ? mine : undefined)}>{t.cta}<ArrowRight /></Link> : <a href={ask} {...wa}><WhatsAppIcon />{t.cta}</a>}</Button>
          {!set && <p className={cn("mt-3 text-center text-sm", dark ? "text-white/75" : "text-soft")}>Te inscribes por WhatsApp mientras publicamos las fechas.</p>}
        </div></article></Reveal>; })}</div>

    <Reveal className="mt-6"><section aria-labelledby="horarios-verano" className="rounded-[2rem] bg-white p-5 shadow-card sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4"><div><h3 id="horarios-verano" className="text-2xl font-extrabold sm:text-[1.7rem]">Horarios disponibles</h3><p className="mt-1 text-soft">Lunes a viernes. {ready ? "Elige tu horario y revisa desde cuándo puedes comenzar." : "Escríbenos para conocer los cupos de cada horario."}</p></div>
        {courses.length > 1 && <div role="group" aria-label="Tipo de curso" className="grid w-full grid-cols-2 gap-1 rounded-xl bg-[#E4EBF1] p-1 sm:w-auto">{courses.map((c) => { const k = c.activity.season!; return <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)} className={cn("h-11 rounded-lg px-2 text-sm font-bold sm:px-4", k === kind ? "bg-white text-navy shadow-sm" : "text-soft")}>{COPY[k].tab}</button>; })}</div>}</div>
      <div role="group" aria-label="Horario" className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{slots.map((s) => { const [label, c] = LOOK[s.state], ok = free(s), on = ok && s.start_time === time, box = "rounded-2xl border-2 px-3.5 py-4 text-left transition last:odd:max-sm:col-span-2 max-[379px]:px-2.5 sm:px-4"; const body = <>
          <span className={cn("block whitespace-nowrap text-lg font-extrabold tracking-tight max-[379px]:text-[15px]", on ? "text-white" : s.state === "agotado" ? "text-soft" : "text-navy")}>{range(s)}</span>
          <span className={cn("mt-1 flex items-center gap-1.5 text-sm font-bold max-[379px]:text-[13px]", on ? "text-aqua" : c.text)}><span className={cn("size-2.5 shrink-0 rounded-full", c.dot)} />{label}</span></>;
        return s.state === "sin_configurar" ? <a key={s.start_time} href={ask} {...wa} aria-label={`${range(s)}: consultar por WhatsApp`} className={cn(box, "border-dashed border-[#B9C8D5] bg-white hover:border-sport")}>{body}</a>
          : <button key={s.start_time} type="button" aria-pressed={on} disabled={!ok} onClick={() => setTime(on ? null : s.start_time)} className={cn(box, on ? "border-navy bg-navy" : c.box)}>{body}</button>; })}</div>
      {ready && <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] font-semibold text-soft">{(["disponible", "ultimos", "agotado"] as const).map((x) => <li key={x} className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-full", LOOK[x][1].dot)} />{LOOK[x][0]}</li>)}</ul>}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-mist p-4 sm:p-5" aria-live="polite">
        <p className="min-w-0 flex-1 basis-64 text-navy">{chosen ? <><strong className="block text-lg">{COPY[kind].title}, {classLabel(classesOf(curPlan))}: {clp(curPlan.price)}</strong><span className="text-soft">{range(chosen)}. Primer inicio con cupo{classesOf(curPlan) > 1 ? " en todas las clases" : ""}: {fmtLong(chosen.next_start!)}.</span></> : ready ? <span className="text-soft">Los cupos se actualizan con cada reserva. Para {classLabel(classesOf(curPlan))} revisamos {classesOf(curPlan) > 1 ? "todas las fechas" : "la fecha"} antes de confirmar.</span> : <><strong className="block text-lg">Estamos preparando la temporada</strong><span className="text-soft">Todavía no publicamos fechas ni cupos en línea. Consúltanos y te ayudamos a inscribirte.</span></>}</p>
        <span className="flex w-full flex-wrap gap-3 sm:w-auto">{chosen && <Button asChild size="lg" className="max-sm:w-full"><Link href={href(cur, curPlan, chosen)}>Reservar este horario<ArrowRight /></Link></Button>}<Button asChild size="lg" variant={ready ? "outline" : "primary"} className={cn("max-sm:w-full max-[379px]:px-3 max-[379px]:text-sm", !ready && "bg-[#157F3F] shadow-none hover:bg-[#106732]")}><a href={ask} {...wa}><WhatsAppIcon />Consultar por WhatsApp</a></Button></span></div>
    </section></Reveal>
  </>;
}
