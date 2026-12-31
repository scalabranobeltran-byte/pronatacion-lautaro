"use client";
import { ClipboardList, CreditCard, Landmark } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";

export type PayMethod = "transferencia" | "presencial" | "planilla";
const LOOK = { transferencia: [Landmark, "Transferencia bancaria"], presencial: [CreditCard, "En el centro, con débito o crédito"], planilla: [ClipboardList, "Descuento por planilla"] } as const;
/** Hora hasta la que se guarda un cupo que se paga al llegar. */
export const holdUntil = (start: string, grace: number) => { const m = +start.slice(0, 2) * 60 + +start.slice(3, 5) + grace; return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

/** Forma de pago. Solo ofrece los medios disponibles para esa reserva; con uno solo, lo explica sin pedir una elección. */
export function PayChoice({ value, onChange, options, hold, people, until }: { value: PayMethod; onChange: (m: PayMethod) => void; options: PayMethod[]; hold: number; people: number; until: string | null }) {
  const spots = people === 1 ? "tu cupo" : "tus cupos";
  const text: Record<PayMethod, string> = {
    transferencia: `Al confirmar apartamos ${spots} por ${hold} minutos y te mostramos los datos para transferir y adjuntar el comprobante.`,
    presencial: `Pagas en recepción al llegar. Guardamos ${spots}${until ? ` hasta las ${until}` : ""}.`,
    planilla: "Tu organización o el centro debe autorizar el descuento antes de confirmar.",
  };
  if (options.length === 1) { const [I, t] = LOOK[options[0]]; return <Card className="flex gap-4 rounded-3xl p-5 sm:px-7"><I className="mt-0.5 size-6 shrink-0 text-sport" /><div className="text-[15px]"><strong className="text-navy">{t}</strong><p className="mt-0.5 text-soft">{text[options[0]]}</p></div></Card>; }
  return <Card className="rounded-3xl p-5 sm:p-7"><h2 id="t-pago" className="font-extrabold text-navy">¿Cómo quieres pagar?</h2>
    <div role="radiogroup" aria-labelledby="t-pago" className="mt-3 grid gap-2.5">{options.map((m) => { const [I, t] = LOOK[m], on = m === value; return (
      <button key={m} type="button" role="radio" aria-checked={on} onClick={() => onChange(m)} className={cn("flex w-full items-start gap-3.5 rounded-2xl border-2 p-4 text-left transition", on ? "border-aqua bg-foam" : "bg-white hover:border-[#9FC4DA]")}>
        <I className="mt-0.5 size-6 shrink-0 text-sport" /><span className="min-w-0 flex-1 text-[15px]"><strong className="block text-navy">{t}</strong><span className="mt-0.5 block text-soft">{text[m]}</span></span>
        <span aria-hidden className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2", on ? "border-sport" : "border-[#B9C8D5]")}>{on && <span className="size-3 rounded-full bg-sport" />}</span></button>); })}</div></Card>;
}
