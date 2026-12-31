import Link from "next/link";
import { Clock, MapPin, Navigation, Phone } from "lucide-react";
import { BookingActions } from "@/components/booking/received";
import { Button, Card } from "@/components/ui";
import { embedLink, fullAddress, igLink, phoneLabel, placeLink, routeLink, shareText, waLink, wazeLink, type Contact } from "@/lib/contact";
import type { Gear } from "@/lib/gear";
import type { Hours } from "@/lib/hours";
import { visits } from "@/lib/ics";
import { SITE } from "@/lib/site";
import { cn, fmtLong, todayCL } from "@/lib/utils";
import type { BookingView } from "@/lib/types";
import { InstagramIcon, WazeIcon, WhatsAppIcon } from "./icons";
import { LocationMap } from "./location-map";
import { ShareButton } from "./share-button";

const ASK = "Hola, voy camino a PRONATACIÓN Pioneros Lautaro. ¿Me podrían ayudar con las indicaciones para llegar?";
const ext = { target: "_blank", rel: "noopener" } as const;

export function LocationSection({ contact: c, hours: h, page, className }: { contact: Contact; hours: Hours; page?: boolean; className?: string }) {
  const H = page ? "h1" : "h2", route = routeLink(c), waze = wazeLink(c), map = embedLink(c);
  return (
    <section id="como-llegar" aria-labelledby="titulo-como-llegar" className={cn("scroll-mt-24 bg-white", className)}>
      <div className="wrap grid gap-8 [&>*]:min-w-0 py-16 sm:py-20 lg:grid-cols-[2fr_3fr] lg:gap-12">
        <div>
          <H id="titulo-como-llegar" className="display text-3xl sm:text-[2.6rem]">¡Estamos más cerca de lo que imaginas!</H>
          <p className="mt-4 text-lg text-soft">A solo 8 kilómetros de Lautaro, encuentra un espacio dedicado al deporte, el aprendizaje y el bienestar.</p>
          <address className="mt-8 space-y-5 not-italic">
            <Line I={MapPin} label="Dirección"><strong className="block text-navy">{c.address}</strong><span className="text-soft">{c.region}</span>{c.directions && <span className="mt-1.5 block whitespace-pre-line text-soft">{c.directions}</span>}</Line>
            <Line I={Phone} label="Teléfono y WhatsApp"><a href={`tel:+${c.whatsapp}`} className="font-bold text-navy hover:text-sport">{phoneLabel(c)}</a></Line>
            <Line I={InstagramIcon} label="Instagram"><a href={igLink(c)} {...ext} className="font-bold text-navy hover:text-sport">@{c.instagram}</a></Line>
            {h.week.length > 0 && <Line I={Clock} label="Horarios de atención">
              {h.status && <span className="mb-1.5 flex items-center gap-2 font-bold text-navy"><span className={cn("size-2.5 shrink-0 rounded-full", h.status.open ? "bg-ok" : "bg-off")} />{h.status.text}</span>}
              <span className="block space-y-0.5">{h.week.map((w) => <span key={w.days} className="flex flex-wrap justify-between gap-x-4 text-soft"><span>{w.days}</span><span className="ml-auto font-semibold text-navy">{w.hours}</span></span>)}</span>
              {h.notices.map((n) => <span key={n} className="mt-2 block text-sm font-semibold text-warn">{n}</span>)}</Line>}
          </address>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {route && <Button asChild size="lg" className="px-3 sm:col-span-2"><a href={route} {...ext}><Navigation />Cómo llegar con Google Maps</a></Button>}
            {waze && <Button asChild size="lg" variant="outline" className="px-3"><a href={waze} {...ext}><WazeIcon />Abrir en Waze</a></Button>}
            <ShareButton text={shareText(c)} url={placeLink(c) ?? `${SITE.url}/como-llegar`} className={waze ? "px-3" : "px-3 sm:col-span-2"} />
            <Button asChild size="lg" className="bg-[#157F3F] px-3 shadow-none hover:bg-[#106732] sm:col-span-2"><a href={waLink(c, ASK)} {...ext}><WhatsAppIcon />Consultar por WhatsApp</a></Button>
          </div>
        </div>
        {map ? <LocationMap src={map} link={placeLink(c)} /> : <PendingMap contact={c} />}
      </div>
    </section>
  );
}
const Line = ({ I, label, children }: { I: React.ElementType; label: string; children: React.ReactNode }) => <div className="flex gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-navy text-aqua"><I className="size-5" /></span><div className="min-w-0 flex-1"><span className="block text-sm text-soft">{label}</span>{children}</div></div>;

/** Mientras falte el punto exacto no se muestra un mapa aproximado: enviaría a las personas a un lugar equivocado. */
const PendingMap = ({ contact: c }: { contact: Contact }) => (
  <div className="relative isolate grid min-h-[356px] place-items-center overflow-hidden rounded-3xl bg-navy p-8 text-center text-white lg:min-h-[456px]">
    <svg viewBox="0 0 600 400" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 -z-10 size-full" aria-hidden><g fill="none" stroke="#00B4D8" strokeWidth="1.5">{[60, 110, 170, 240, 320].map((r, i) => <circle key={r} cx="300" cy="165" r={r} opacity={0.26 - i * 0.045} />)}</g></svg>
    <div className="max-w-sm"><span className="mx-auto grid size-20 place-items-center rounded-full bg-aqua text-navy"><MapPin className="size-9" /></span><p className="mt-6 text-2xl font-extrabold">{c.address}</p><p className="mt-2 text-white/80">Pronto verás aquí el mapa. Mientras tanto, escríbenos por WhatsApp y te guiamos hasta el recinto.</p></div>
  </div>
);

/** Se muestra solo con la reserva confirmada: antes podría entenderse como un pago aprobado. */
export function ArrivalCard({ b, contact: c, gear }: { b: BookingView; contact: Contact; gear: Gear }) {
  const today = todayCL(), s = b.sessions.find((x) => x.date >= today) ?? b.sessions[0];
  return <Card className="rise mb-6 overflow-hidden"><div className="bg-navy px-6 py-6 text-white sm:px-8"><h2 className="text-2xl font-extrabold text-white">¡Te esperamos en PRONATACIÓN!</h2></div>
    <div className="grid gap-6 p-6 sm:p-8"><dl className="grid gap-4 sm:grid-cols-2">{([[visits(b).length > 1 ? "Próxima sesión" : "Fecha", s ? fmtLong(s.date).replace(/^./, (x) => x.toUpperCase()) : "—"], ["Horario", s ? visits(b).filter((x) => x.date === s.date).map((x) => `${x.start} a ${x.end}`).join(" y ") : "—"], ["Actividad", b.activity], ["Dirección", fullAddress(c)]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="font-bold text-navy">{v}</dd></div>)}</dl>
      <BookingActions b={b} contact={c} gear={gear} /></div></Card>;
}
