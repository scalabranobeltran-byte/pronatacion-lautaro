"use client";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Field, Input, Select } from "@/components/ui";
import { addDays, hm, isoDow, todayCL } from "@/lib/utils";
import type { Activity, Schedule } from "@/lib/types";

export function QuickSearch({ activities, schedules, horizon, maxPeople }: { activities: Activity[]; schedules: Schedule[]; horizon: number; maxPeople: number }) {
  const router = useRouter(); const today = todayCL();
  const [slug, setSlug] = useState(activities[0]?.slug ?? "");
  // Si hoy ya no quedan horarios, la búsqueda parte en mañana.
  const [date, setDate] = useState(() => { const now = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" }).format(new Date()); return schedules.some((s) => s.activity_id === activities[0]?.id && !s.course_id && s.weekdays.includes(isoDow(today)) && hm(s.start_time) > now) ? today : addDays(today, 1); }); const [time, setTime] = useState(""); const [people, setPeople] = useState(1);
  // Con señal lenta se puede elegir antes de que cargue la página: se conserva lo que ya muestra el formulario.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { const v = (n: string) => (form.current?.elements.namedItem(n) as HTMLInputElement | null)?.value; setSlug((x) => v("actividad") || x); setDate((x) => v("fecha") || x); setTime((x) => v("hora") || x); setPeople((x) => Number(v("personas")) || x); }, []);
  const act = activities.find((a) => a.slug === slug);
  const times = useMemo(() => [...new Set(schedules.filter((s) => s.activity_id === act?.id && !s.course_id && s.weekdays.includes(isoDow(date))).map((s) => hm(s.start_time)))].sort(), [act, date, schedules]);
  return (
    <form ref={form} className="grid gap-4 rounded-3xl bg-white p-5 shadow-lift sm:grid-cols-2 sm:p-6 lg:grid-cols-[1.3fr_1fr_1fr_.8fr_auto] lg:items-end" onSubmit={(e) => { e.preventDefault(); router.push(`/reservar?${new URLSearchParams({ actividad: slug, fecha: date, ...(times.includes(time) && { hora: time }), personas: String(people) })}`); }}>
      <Field label="Actividad"><Select name="actividad" value={slug} onChange={(e) => setSlug(e.target.value)}>{activities.map((a) => <option key={a.id} value={a.slug}>{a.name}</option>)}</Select></Field>
      <Field label="Fecha"><Input name="fecha" type="date" value={date} min={today} max={addDays(today, horizon)} onChange={(e) => setDate(e.target.value || today)} /></Field>
      <Field label="Horario"><Select name="hora" value={times.includes(time) ? time : ""} onChange={(e) => setTime(e.target.value)}><option value="">{times.length ? "Cualquier horario" : "Sin horarios ese día"}</option>{times.map((t) => <option key={t}>{t}</option>)}</Select></Field>
      <Field label="Personas"><Select name="personas" value={people} onChange={(e) => setPeople(+e.target.value)}>{Array.from({ length: maxPeople }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Select></Field>
      <Button className="sm:col-span-2 lg:col-span-1"><Search />Buscar disponibilidad</Button>
    </form>
  );
}
