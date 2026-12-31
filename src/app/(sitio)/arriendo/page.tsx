import type { Metadata } from "next";
import { PageHead, SectionTitle } from "@/components/site/blocks";
import { RentalForm } from "@/components/site/forms";
import { RentalRates } from "@/components/site/rental-rates";
import { Card } from "@/components/ui";
import { getMe } from "@/lib/auth";
import { getCatalog } from "@/lib/data";
import { hm } from "@/lib/utils";
export const metadata: Metadata = { title: "Arriendo de carriles" };
export default async function Page() {
  const [{ rates, settings, schedules, activities }, me] = await Promise.all([getCatalog(), getMe()]);
  const nl = activities.find((a) => a.slug === "nado-libre")?.id; const times = [...new Set(schedules.filter((s) => s.activity_id === nl).map((s) => hm(s.start_time)))].sort();
  return <><PageHead title="¡Tu grupo, su propio espacio!" image="/img/carriles.jpg">Entrenamientos en un carril exclusivo y reservado para clubes, equipos, instituciones y deportistas.</PageHead>
    <div className="wrap grid gap-12 py-14 lg:grid-cols-[1fr_1.1fr]"><section><SectionTitle title="Valores">Sesiones de 1 hora, valores por carril.</SectionTitle><RentalRates rates={rates} note={settings.rental_rate_note} /></section>
      <section><SectionTitle title="Solicita tu horario">Revisamos la disponibilidad y te respondemos con la aprobación y el total.</SectionTitle><Card className="p-6 sm:p-8"><RentalForm me={me} times={times} /></Card></section></div></>;
}
