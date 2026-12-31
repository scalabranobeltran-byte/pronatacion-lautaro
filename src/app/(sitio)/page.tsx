import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BadgePercent, CalendarCheck2, CalendarHeart, Handshake, QrCode, ReceiptText, ShowerHead, Thermometer, Waves } from "lucide-react";
import { ActivityCard, SectionTitle } from "@/components/site/blocks";
import { HeroVideo } from "@/components/site/hero-video";
import { GearSection } from "@/components/site/gear";
import { LocationSection } from "@/components/site/location";
import { QuickSearch } from "@/components/site/quick-search";
import { SummerSection } from "@/components/site/summer";
import { HelpCard, SwimCard, swimHref } from "@/components/site/swim-card";
import { Button } from "@/components/ui";
import { getCatalog, getGear, getLocation, getSeason, getSwimToday, isSwim } from "@/lib/data";
import { cn } from "@/lib/utils";

export default async function Home() {
  const [{ activities, plans, schedules, settings }, loc, season, gear, today] = await Promise.all([getCatalog(), getLocation(), getSeason(), getGear(), getSwimToday()]);
  const open = activities.filter((a) => !a.convenio_only && !a.season), swim = open.find(isSwim), rest = open.filter((a) => a !== swim);
  return <>
    {/* En celular los textos van abajo, para dejar a la nadadora a la vista; en computador el alto sigue la proporción del video. */}
    <section className="relative isolate flex flex-col bg-navy text-white max-sm:min-h-[calc(var(--alto,100svh)-env(safe-area-inset-bottom))] max-sm:justify-end lg:min-h-[min(47.96vw,calc(100svh-7rem))] lg:justify-center">
      <HeroVideo />
      <div className="wrap pb-40 pt-8 sm:pb-44 [@media(max-height:620px)_and_(max-width:639px)]:pt-4 sm:pt-28 lg:pt-32">
        <h1 className="display max-w-[15ch] text-[2.7rem] uppercase text-white sm:text-7xl">Tu próximo desafío comienza en el agua.</h1>
        <p className="mt-6 max-w-xl text-lg text-white/85 [text-shadow:0_0_16px_rgb(6_43_73/.85),0_0_5px_rgb(6_43_73/.7)] sm:text-xl [@media(max-height:620px)_and_(max-width:639px)]:mt-3">Aprende, entrena y disfruta en el primer centro de natación de Lautaro.</p>
        <div className="mt-9 flex flex-wrap gap-3 [@media(max-height:620px)_and_(max-width:639px)]:mt-6 [@media(max-height:620px)_and_(max-width:639px)]:gap-2 [@media(max-height:620px)_and_(max-width:639px)]:[&_a]:h-12 [@media(max-height:620px)_and_(max-width:639px)]:[&_a]:px-3.5 [@media(max-height:620px)_and_(max-width:639px)]:[&_a]:text-sm"><Button asChild variant="aqua" size="lg"><Link href={swimHref()}>Reservar nado libre<ArrowRight /></Link></Button><Button asChild variant="glass" size="lg"><Link href="/actividades">Ver otras actividades</Link></Button></div>
      </div>
    </section>
    <div className="wrap relative z-10 -mt-24"><QuickSearch activities={open.filter((a) => a.bookable && a.slug !== "cursos-intensivos")} schedules={schedules} horizon={settings.booking_horizon_days ?? 30} maxPeople={settings.max_people_per_booking ?? 10} /></div>

    {season && <SummerSection season={season} contact={loc.contact} />}

    <section className="wrap py-20"><SectionTitle title="Encuentra tu actividad ideal">Opciones para aprender, entrenar, moverte y disfrutar del agua.</SectionTitle>
      {swim && <SwimCard a={swim} plans={plans} today={today} className="mb-5" />}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rest.map((a) => <ActivityCard key={a.id} a={a} plans={plans.filter((p) => p.activity_id === a.id && !p.convenio_only)} />)}{rest.length % 3 === 2 && <HelpCard contact={loc.contact} />}</div></section>

    <section className="bg-navy text-white"><div className="wrap grid gap-12 py-20 lg:grid-cols-[1fr_1.1fr] lg:items-center">
      <div><h2 className="display text-3xl text-white sm:text-[2.6rem]">Una piscina hecha para nadar en serio, todo el año.</h2>
        <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8">{[["25 m", "Piscina semiolímpica"], ["6", "Carriles de entrenamiento"], ["1,10–2,10 m", "Profundidad gradual"], ["Techada", "Y temperada todo el año"]].map(([n, t]) => <div key={t} className="border-l-2 border-aqua pl-4"><dt className="text-white/70">{t}</dt><dd className="mt-1 whitespace-nowrap text-[1.65rem] font-extrabold tracking-tight sm:text-4xl">{n}</dd></div>)}</dl>
        <Button asChild variant="glass" className="mt-10"><Link href="/instalaciones">Conocer las instalaciones</Link></Button></div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4">{[["camarines", "Camarines", "Camarines con casilleros y bancas"], ["duchas", "Duchas", "Duchas con separación"]].map(([s, t, alt], i) => <figure key={s} className={cn("relative aspect-[4/5] overflow-hidden rounded-3xl", i && "mt-8 sm:mt-12")}><Image src={`/img/${s}.jpg`} alt={alt} fill sizes="(min-width:1024px) 25vw, 50vw" className="object-cover" /><figcaption className="absolute inset-x-0 bottom-0 bg-linear-to-t from-navy/85 to-transparent p-4 pt-12 font-bold sm:p-5 sm:pt-14">{t}</figcaption></figure>)}</div></div></section>

    <section className="wrap py-20"><SectionTitle title="Reserva en minutos, sin filas">Tu cupo queda apartado mientras realizas la transferencia{settings.onsite_pay ? ", o hasta que llegues si pagas en el centro" : ""}.</SectionTitle>
      <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">{([[CalendarCheck2, "Elige tu horario", "Ves los cupos reales de cada sesión antes de decidir."], [Waves, "Confirma tus datos", settings.onsite_pay ? "Solo nombre, teléfono y correo. No necesitas una cuenta." : `Apartamos tu cupo durante ${settings.hold_minutes ?? 15} minutos.`], [ReceiptText, settings.onsite_pay ? "Paga como prefieras" : "Transfiere y adjunta", settings.onsite_pay ? "Transfiere y sube el comprobante, o paga al llegar con débito o crédito." : "Sube el comprobante desde tu celular; el equipo lo valida."], [QrCode, "Ingresa con tu QR", "Lo recibes al confirmarse el pago y lo muestras en recepción."]] as const).map(([I, t, d]) => <li key={t}><I className="size-8 text-sport" strokeWidth={1.7} /><h3 className="mt-4 text-lg font-extrabold">{t}</h3><p className="mt-1.5 text-soft">{d}</p></li>)}</ol></section>

    <GearSection gear={gear} />

    <section className="wrap py-20"><div className="relative overflow-hidden rounded-3xl bg-sport text-white"><div className="grid md:grid-cols-2"><div className="p-8 sm:p-12"><Handshake className="size-9" strokeWidth={1.6} /><h2 className="display mt-4 text-3xl text-white sm:text-4xl">Bienestar para tu equipo de trabajo</h2><p className="mt-4 text-white">Convenios para empresas e instituciones que quieren que su gente se mueva más.</p><Button asChild size="lg" className="mt-7 bg-white text-navy shadow-none hover:bg-mist"><Link href="/convenios">Conocer los convenios</Link></Button></div>
      <ul className="grid content-center divide-y divide-white/15 bg-sport-dark px-8 py-4 sm:px-12">{([[BadgePercent, "Tarifas preferenciales", "Para trabajadores validados por su organización."], [ReceiptText, "Descuento por planilla", "Según lo acordado con cada organización."], [CalendarHeart, "Hidrogimnasia sin costo", "Un evento al mes, sujeto a disponibilidad."]] as const).map(([I, t, d]) => <li key={t} className="flex items-start gap-4 py-5"><I className="mt-0.5 size-7 shrink-0 text-[#8FE3F5]" strokeWidth={1.7} /><span><strong className="block text-lg">{t}</strong><span className="text-white/85">{d}</span></span></li>)}</ul></div></div></section>

    <section className="border-t bg-mist"><div className="wrap flex flex-wrap items-center justify-between gap-6 py-10 font-semibold text-navy">{([[Thermometer, "Piscina temperada"], [ShowerHead, "Duchas con agua caliente"], [Waves, "Camarines equipados"]] as const).map(([I, t]) => <span key={t} className="flex items-center gap-2.5"><I className="size-5 text-sport" />{t}</span>)}<Link href="/preguntas-frecuentes" className="flex items-center gap-2 text-sport">Resuelve tus dudas<ArrowRight className="size-4" /></Link></div></section>

    <LocationSection {...loc} />
  </>;
}
