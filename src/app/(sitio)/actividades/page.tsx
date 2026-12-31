import type { Metadata } from "next";
import { ActivityCard, PageHead } from "@/components/site/blocks";
import { SummerBanner } from "@/components/site/summer";
import { HelpCard, SwimCard } from "@/components/site/swim-card";
import { getCatalog, getContact, getSeason, getSwimToday, isSwim } from "@/lib/data";
export const metadata: Metadata = { title: "Actividades" };
export default async function Page() {
  const [{ activities, plans }, season, today, contact] = await Promise.all([getCatalog(), getSeason(), getSwimToday(), getContact()]), open = activities.filter((a) => !a.season), swim = open.find(isSwim), rest = open.filter((a) => a !== swim);
  return <><PageHead title="Actividades para cada forma de nadar" image="/img/piscina.jpg">Niños, jóvenes y adultos, desde el primer chapuzón hasta el entrenamiento constante.</PageHead>
    {season && <div className="wrap pt-14"><SummerBanner season={season} /></div>}
    <div className="wrap py-14">{swim && <SwimCard a={swim} plans={plans} today={today} className="mb-5" />}<div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{rest.map((a) => <ActivityCard key={a.id} a={a} plans={plans.filter((p) => p.activity_id === a.id)} />)}{rest.length % 3 === 2 && <HelpCard contact={contact} />}</div></div></>;
}
