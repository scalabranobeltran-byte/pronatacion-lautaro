import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { PageHead } from "@/components/site/blocks";
import { Button } from "@/components/ui";
import { getCatalog, getGear, getSeasonInfo } from "@/lib/data";
import { toContact, waLink } from "@/lib/contact";
import { gearText } from "@/lib/gear";
export const metadata: Metadata = { title: "Preguntas frecuentes" };
export default async function Page() {
  const [{ settings: s }, gear, season] = await Promise.all([getCatalog(), getGear(), getSeasonInfo()]); const hold = s.hold_minutes ?? 15;
  const QA: [string, string][] = [
    ["¿Qué debo llevar?", gearText(gear) || "Escríbenos y te contamos qué traer según tu actividad."],
    ["¿Necesito reservar antes de ir?", "Sí. La reserva previa es obligatoria y los cupos son limitados. Puedes ver los cupos disponibles y reservar en esta página."],
    ["¿Cómo pago?", `Por transferencia bancaria. Al reservar verás los datos y tendrás ${hold} minutos para adjuntar el comprobante; durante ese tiempo tu cupo queda apartado. El equipo revisa el pago y recién entonces se confirma la reserva.${s.onsite_pay ? " Si reservas un pase, también puedes elegir pagar en el centro con débito o crédito al llegar. Los planes se pueden pagar con tarjeta en recepción." : ""}`],
    ["¿Qué pasa si no alcanzo a enviar el comprobante?", `Pasados los ${hold} minutos el cupo se libera automáticamente. Puedes volver a reservar si aún hay disponibilidad.`],
    ["¿Cómo funcionan los planes de 2 y 3 veces por semana?", "Son mensuales y de horario fijo: martes y jueves, o lunes, miércoles y viernes. Antes de confirmar revisamos que haya cupo en todas las sesiones del periodo."],
    ["¿Qué necesito para entrar a la escuela formativa?", "Autonomía básica en el agua: flotar y desplazarse con seguridad. Realizamos una evaluación previa que puedes solicitar desde tu cuenta."],
    ["¿Y si no sé nadar?", `${season ? `Los cursos de ${season.name.toLowerCase()} no exigen conocimientos previos: hay grupales desde los 6 años y personalizados desde los 3. ` : ""}Los cursos intensivos también están pensados para partir desde cero, desde los 6 años, y se habilitan por temporada.`],
    ["¿Puedo cancelar o reagendar?", s.cancellation_policy ?? "Escríbenos por WhatsApp y revisaremos tu caso."],
    ["¿Qué profundidad tiene la piscina?", "El descenso es gradual, desde 1,10 metros en la zona baja hasta 2,10 metros en la zona profunda."],
    ["¿Cuántas personas pueden usar un carril arrendado?", `Hasta ${s.rental_max_per_lane ?? 8} personas por carril.`],
  ];
  return <><PageHead title="Preguntas frecuentes">Lo que conviene saber antes de tu primera visita.</PageHead>
    <div className="wrap max-w-3xl py-12"><div className="divide-y border-y">{QA.map(([q, a]) => <details key={q} className="group"><summary className="flex list-none items-center justify-between gap-4 py-5 text-lg font-bold text-navy [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="size-5 shrink-0 text-sport transition group-open:rotate-180" /></summary><p className="pb-6 pr-8 leading-relaxed text-soft">{a}</p></details>)}</div>
      <div className="mt-10 rounded-3xl bg-mist p-8 text-center"><h2 className="text-xl font-extrabold">¿Te quedó una duda?</h2><Button asChild className="mt-4"><a href={waLink(toContact(s.contact))}>Escribir por WhatsApp</a></Button></div></div></>;
}
