import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
const STEPS = ["Actividad", "Plan", "Horario", "Datos", "Pago", "Listo"];
export function Stepper({ step }: { step: number }) {
  return (
    <div className="bg-navy text-white"><div className="wrap py-4">
      <div className="mb-2.5 flex items-baseline justify-between text-sm sm:hidden"><strong>{STEPS[step - 1]}</strong><span className="text-white/70">Paso {step} de 6</span></div>
      <ol className="grid grid-cols-6 gap-1.5 sm:gap-3" aria-label={`Paso ${step} de 6: ${STEPS[step - 1]}`}>{STEPS.map((s, i) => { const n = i + 1, done = n < step || step === 6; return (
        <li key={s} aria-current={n === step ? "step" : undefined}><span className={cn("block h-1.5 rounded-full transition-colors duration-500", done || n === step ? "bg-aqua" : "bg-white/20")} /><span className={cn("mt-2 hidden items-center gap-1.5 text-sm font-semibold sm:flex", n <= step ? "text-white" : "text-white/50")}>{done && <Check className="size-4 text-aqua" />}{s}</span></li>); })}</ol>
    </div></div>
  );
}
