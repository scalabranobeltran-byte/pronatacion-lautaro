"use client";
import { useState } from "react";
import { saveLocation } from "@/app/actions/admin";
import { LocationMap } from "@/components/site/location-map";
import { Alert, Button, Card, Field, Input, Textarea } from "@/components/ui";
import { embedLink, inRegion, parseCoords, phoneLabel, placeLink, routeLink, toContact } from "@/lib/contact";
import type { Row } from "@/lib/types";
import { useAct } from "./kit";

export function LocationAdmin({ value }: { value: unknown }) {
  const c = toContact(value), { busy, run, note } = useAct();
  const [v, setV] = useState<Row>({ address: c.address, region: c.region, lat: c.lat === null ? "" : String(c.lat), lng: c.lng === null ? "" : String(c.lng), maps_url: c.maps_url ?? "", waze_url: c.waze_url ?? "", embed_url: c.embed_url ?? "", whatsapp: phoneLabel(c), instagram: c.instagram, directions: c.directions ?? "" });
  const [paste, setPaste] = useState(""), [help, setHelp] = useState("");
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value }), text = (k: string, p?: Row) => ({ value: v[k], onChange: set(k), autoComplete: "off", ...p });
  const lat = Number(String(v.lat).replace(",", ".")), lng = Number(String(v.lng).replace(",", ".")), draft = toContact({ ...v, lat: v.lat ? lat : null, lng: v.lng ? lng : null }), map = embedLink(draft);
  const read = (s: string) => {
    setPaste(s); if (!s.trim()) return setHelp(""); const p = parseCoords(s);
    if (!p) return setHelp(/goo\.gl/.test(s) ? "Los enlaces cortos no traen las coordenadas. Pega los dos números, y usa el enlace corto en “Enlace oficial de Google Maps”." : "No encontramos coordenadas en ese texto.");
    if (!inRegion(p.lat, p.lng)) return setHelp("Ese punto queda fuera de La Araucanía. Revisa que sea el recinto."); setHelp(""); setV({ ...v, lat: String(p.lat), lng: String(p.lng) });
  };
  return <div className="grid items-start gap-5 xl:grid-cols-2">
    <Card className="p-6"><h2 className="font-extrabold">Ubicación y contacto</h2><p className="mb-5 text-sm text-soft">Se usa en la portada, Cómo llegar, Contacto, el pie de página, las reservas confirmadas y los correos.</p>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(() => saveLocation(v)); }}>
        <Field label="Dirección" className="sm:col-span-2"><Input required {...text("address")} /></Field><Field label="Región y país" className="sm:col-span-2"><Input required {...text("region")} /></Field>
        <div className="rounded-2xl bg-mist p-4 sm:col-span-2"><Field label="Pegar punto de Google Maps" error={help || undefined} hint="En Google Maps, mantén presionada la entrada del recinto (o haz clic derecho en el computador) y copia los dos números que aparecen."><Input value={paste} onChange={(e) => read(e.target.value)} autoComplete="off" placeholder="Latitud, longitud" /></Field>
          <div className="mt-4 grid grid-cols-2 gap-4"><Field label="Latitud"><Input inputMode="text" {...text("lat", { placeholder: "Sin definir" })} /></Field><Field label="Longitud"><Input inputMode="text" {...text("lng", { placeholder: "Sin definir" })} /></Field></div></div>
        <Field label="Enlace oficial de Google Maps" className="sm:col-span-2" hint="Opcional. Google Maps → Compartir → Copiar vínculo."><Input {...text("maps_url")} /></Field>
        <Field label="Enlace de Waze" className="sm:col-span-2" hint="Opcional. Si queda vacío, se usa el punto de arriba."><Input {...text("waze_url")} /></Field>
        <Field label="Código para insertar el mapa" className="sm:col-span-2" hint="Opcional. Google Maps → Compartir → Insertar un mapa → Copiar HTML. Muestra la ficha del centro en vez de un punto simple."><Input {...text("embed_url")} /></Field>
        <Field label="WhatsApp"><Input required inputMode="tel" {...text("whatsapp")} /></Field><Field label="Instagram"><Input required {...text("instagram")} /></Field>
        <Field label="Indicaciones para llegar" className="sm:col-span-2" hint="Opcional. Por ejemplo, referencias del camino o del portón."><Textarea maxLength={600} {...text("directions")} /></Field>
        {note && <div className="sm:col-span-2">{note}</div>}<Button size="lg" className="sm:col-span-2" loading={busy}>Guardar ubicación y contacto</Button></form></Card>
    <Card className="p-6"><h2 className="font-extrabold">Vista previa del mapa</h2>{map ? <><p className="mb-4 text-sm text-soft">Comprueba que el marcador quede en la entrada del recinto antes de guardar.</p><LocationMap key={map} src={map} link={placeLink(draft)} />{routeLink(draft) && <Button asChild variant="outline" className="mt-4 w-full"><a href={routeLink(draft)!} target="_blank" rel="noopener">Probar la ruta en Google Maps</a></Button>}</> : <Alert tone="orange" className="mt-4">Falta el punto exacto. El sitio no muestra el mapa ni los botones de ruta para no enviar a nadie a un lugar equivocado.</Alert>}</Card></div>;
}
