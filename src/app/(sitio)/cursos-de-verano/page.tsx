import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/site/blocks";
import { GearSection } from "@/components/site/gear";
import { WhatsAppIcon } from "@/components/site/icons";
import { LocationSection } from "@/components/site/location";
import { SummerSection } from "@/components/site/summer";
import { Button } from "@/components/ui";
import { waLink } from "@/lib/contact";
import { getGear, getLocation, getSeason, getSeasonInfo } from "@/lib/data";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSeasonInfo();
  return { title: s ? `Cursos de ${s.name.toLowerCase()}` : "Cursos de verano", description: "Aprende a nadar en Lautaro: cursos grupales desde los 6 años y personalizados desde los 3 años, junto a profesores en piscina temperada.", openGraph: { images: ["/img/verano.jpg"] } };
}
export default async function Page() {
  const [season, loc, gear] = await Promise.all([getSeason(), getLocation(), getGear()]);
  return <>{season ? <SummerSection season={season} contact={loc.contact} page /> : <PageHead title="Cursos de verano">
      <p>La temporada está cerrada por ahora. Escríbenos y te contamos cuándo abre la próxima.</p>
      <div className="mt-7 flex flex-wrap gap-3"><Button asChild size="lg" variant="aqua"><a href={waLink(loc.contact, "Hola, quiero saber cuándo comienzan los próximos cursos de verano.")} target="_blank" rel="noopener"><WhatsAppIcon />Consultar por WhatsApp</a></Button><Button asChild size="lg" variant="glass"><Link href="/actividades">Ver otras actividades</Link></Button></div></PageHead>}
    <GearSection gear={gear} /><LocationSection {...loc} /></>;
}
