import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const SWIM_STEPS = ["Elige tu horario", "Tus datos", "Pago y confirmación"];
/** Avance de la reserva de nado libre. `done` marca los tres pasos como completos. */
export function SwimProgress({ step, done, onStep }: { step: number; done?: boolean; onStep?: (n: number) => void }) {
  return (
    <ol className="grid grid-cols-3 gap-2 sm:gap-4" aria-label={`Paso ${step} de 3: ${SWIM_STEPS[step - 1]}`}>{SWIM_STEPS.map((label, i) => {
      const n = i + 1, ok = done || n < step, on = n === step;
      const inner = <><span className="block h-1.5 overflow-hidden rounded-full bg-white/20"><span className={cn("block h-full origin-left rounded-full bg-aqua transition-transform duration-500", ok || on ? "scale-x-100" : "scale-x-0")} /></span>
        <span className="mt-2.5 flex items-start gap-1.5 sm:min-h-7 sm:items-center sm:gap-2.5"><span className={cn("text-sm font-extrabold tabular-nums sm:text-lg", ok || on ? "text-aqua" : "text-white/70")}>{ok ? <Check className="mt-0.5 size-4 sm:mt-0 sm:size-5" strokeWidth={3} aria-label="Completado" /> : `0${n}`}</span><span className={cn("text-[13px] font-bold leading-tight sm:text-base", ok || on ? "text-white" : "text-white/70")}>{label}</span></span></>;
      return <li key={label} aria-current={on && !done ? "step" : undefined}>{onStep && n < step ? <button type="button" onClick={() => onStep(n)} className="block w-full pb-1 text-left">{inner}</button> : <div className="pb-1">{inner}</div>}</li>;
    })}</ol>
  );
}
