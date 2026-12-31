import type { Metadata } from "next";
import { MapPin, Phone } from "lucide-react";
import { ContactForm } from "@/components/site/forms";
import { InstagramIcon, WhatsAppIcon } from "@/components/site/icons";
import { PageHead } from "@/components/site/blocks";
import { Button, Card } from "@/components/ui";
import { LocationSection } from "@/components/site/location";
import { fullAddress, igLink, phoneLabel, waLink } from "@/lib/contact";
import { getLocation } from "@/lib/data";
export const metadata: Metadata = { title: "Contacto" };
export default async function Page() {
  const loc = await getLocation(), c = loc.contact;
  return <><PageHead title="Conversemos">Resolvemos dudas sobre actividades, horarios, convenios y arriendo de carriles.</PageHead>
    <div className="wrap grid gap-10 py-14 lg:grid-cols-[1fr_1.2fr]"><div className="space-y-6">
      {([[MapPin, "Dirección", fullAddress(c), "#como-llegar"], [Phone, "Teléfono", phoneLabel(c), `tel:+${c.whatsapp}`], [InstagramIcon, "Instagram", "@" + c.instagram, igLink(c)]] as const).map(([I, t, d, h]) => <a key={t} href={h} className="flex gap-4 rounded-2xl p-2 hover:bg-mist"><span className="grid size-12 shrink-0 place-items-center rounded-xl bg-navy text-aqua"><I className="size-5" /></span><span><span className="text-sm text-soft">{t}</span><strong className="block text-navy">{d}</strong></span></a>)}
      <Button asChild size="lg" className="w-full bg-[#157F3F] shadow-none hover:bg-[#106732]"><a href={waLink(c)}><WhatsAppIcon />Escribir por WhatsApp</a></Button></div>
      <Card className="p-6 sm:p-8"><h2 className="mb-5 text-xl font-extrabold">Envíanos un mensaje</h2><ContactForm /></Card></div><LocationSection {...loc} className="border-t" /></>;
}
