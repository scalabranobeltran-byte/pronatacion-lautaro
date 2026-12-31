import { Card } from "@/components/ui";
import { clp } from "@/lib/utils";
import type { Row } from "@/lib/types";
export function RentalRates({ rates, note }: { rates: Row[]; note?: string | null }) {
  const groups = Object.entries(Object.groupBy(rates, (r) => (r.max_lanes === r.min_lanes ? `${r.min_lanes} carril` : `Desde ${r.min_lanes} carriles`)));
  return <><div className="grid gap-4 md:grid-cols-2">{groups.map(([g, l]) => <Card key={g} className="p-6"><h3 className="text-lg font-extrabold">{g}</h3><ul className="mt-3 divide-y">{l!.sort((a, b) => a.weekly_frequency - b.weekly_frequency).map((r) => <li key={r.id} className="flex items-baseline justify-between py-3"><span className="text-soft">{r.weekly_frequency} {r.weekly_frequency === 1 ? "vez" : "veces"} por semana</span><strong className="text-2xl font-extrabold text-navy">{clp(r.price_per_lane)}</strong></li>)}</ul></Card>)}</div>
    <p className="mt-4 text-sm text-soft">{note ?? "Valor por carril según catálogo. El equipo confirma el total y la modalidad de cobro al revisar tu solicitud."}</p></>;
}
