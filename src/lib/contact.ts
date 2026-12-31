/** Ubicación y contacto: única fuente para el sitio, los correos y los mensajes. Se edita en Configuración → Ubicación y contacto. */
export type Contact = { address: string; region: string; lat: number | null; lng: number | null; maps_url: string | null; waze_url: string | null; embed_url: string | null; whatsapp: string; instagram: string; directions: string | null };
/** Respaldo si la base no responde. No incluye coordenadas a propósito: nunca se muestra un punto sin confirmar. */
const BASE: Contact = { address: "Camino Quilacura, km 8, Lautaro", region: "Región de La Araucanía, Chile", lat: null, lng: null, maps_url: null, waze_url: null, embed_url: null, whatsapp: "56987830972", instagram: "pronatacion_pioneros", directions: null };

const onHost = (v: unknown, ok: (u: URL) => boolean) => { try { const u = new URL(String(v)); return u.protocol === "https:" && !u.username && ok(u) ? u.href : null; } catch { return null; } };
export const googleUrl = (v: unknown) => onHost(v, (u) => /^((www|maps)\.)?google\.(com|cl)$/.test(u.hostname) && (u.hostname.startsWith("maps.") || u.pathname.startsWith("/maps")) || u.hostname === "maps.app.goo.gl" || (u.hostname === "goo.gl" && u.pathname.startsWith("/maps")));
export const wazeUrl = (v: unknown) => onHost(v, (u) => /^((www|ul)\.)?waze\.com$/.test(u.hostname));
/** Acepta el enlace o el código <iframe> completo que entrega Google Maps en Compartir → Insertar un mapa. */
export const embedUrl = (v: unknown) => onHost(/src="([^"]+)"/.exec(String(v))?.[1].replace(/&amp;/g, "&") ?? v, (u) => u.hostname === "www.google.com" && u.pathname.startsWith("/maps/embed"));

/** Kilómetros entre el punto y el centro del mapa insertado; null si el código no lo indica. */
export function embedGap(embed: string | null, lat: number, lng: number) {
  const m = /!2d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/.exec(embed ?? ""); return m ? Math.hypot((+m[2] - lat) * 111, (+m[1] - lng) * 111 * Math.cos((lat * Math.PI) / 180)) : null;
}
/** Límites aproximados de La Araucanía: detectan un signo olvidado o latitud y longitud invertidas. */
export const inRegion = (lat: number, lng: number) => lat > -39.7 && lat < -37.5 && lng > -73.6 && lng < -70.8;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
export function toContact(v: unknown): Contact {
  const c = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof Contact, unknown>>, text = (k: "address" | "region" | "whatsapp" | "instagram") => (typeof c[k] === "string" && c[k] ? (c[k] as string) : BASE[k]);
  const lat = num(c.lat), lng = num(c.lng), pin = lat !== null && lng !== null && inRegion(lat, lng);
  return { address: text("address"), region: text("region"), whatsapp: text("whatsapp").replace(/\D/g, ""), instagram: text("instagram"), lat: pin ? lat : null, lng: pin ? lng : null, maps_url: googleUrl(c.maps_url), waze_url: wazeUrl(c.waze_url), embed_url: embedUrl(c.embed_url), directions: typeof c.directions === "string" && c.directions ? c.directions : null };
}
/** Lee coordenadas copiadas de Google Maps ("-38.5, -72.4") o de un enlace largo. */
export function parseCoords(s: string) {
  const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(s) ?? /[?&](?:q|query|ll|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i.exec(s) ?? /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(s) ?? /^\s*\(?(-?\d{1,2}[.,]\d+)\s*[,;\s]\s*(-?\d{1,3}[.,]\d+)\)?\s*$/.exec(s);
  return m ? { lat: +m[1].replace(",", "."), lng: +m[2].replace(",", ".") } : null;
}

const pin = (c: Contact) => (c.lat !== null && c.lng !== null ? `${c.lat},${c.lng}` : null);
/** Ruta en Google Maps desde donde esté la persona. null si aún no hay un punto confirmado. */
export const routeLink = (c: Contact) => (pin(c) ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pin(c)!)}` : c.maps_url);
export const wazeLink = (c: Contact) => c.waze_url ?? (pin(c) ? `https://waze.com/ul?ll=${encodeURIComponent(pin(c)!)}&navigate=yes&utm_source=pronatacion` : null);
/** Lugar para compartir: el enlace oficial del centro o, si no hay, el punto. */
export const placeLink = (c: Contact) => c.maps_url ?? (pin(c) ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pin(c)!)}` : null);
/** Mapa insertado: el código oficial de Google si se guardó; con clave, la API de inserción (gratuita); si no, el mapa simple centrado en el punto. */
export function embedLink(c: Contact, zoom = 13) {
  if (c.embed_url) return c.embed_url; const p = pin(c); if (!p) return null; const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY, q = encodeURIComponent(p);
  return key ? `https://www.google.com/maps/embed/v1/place?key=${key}&q=${q}&zoom=${zoom}&language=es` : `https://www.google.com/maps?q=${q}&z=${zoom}&hl=es&output=embed`;
}
export const phoneLabel = (c: Contact) => c.whatsapp.replace(/^(56)(9)(\d{4})(\d{4})$/, "+$1 $2 $3 $4").replace(/^(\d)/, "+$1");
export const igLink = (c: Contact) => `https://instagram.com/${encodeURIComponent(c.instagram)}`;
export const waLink = (c: Contact, text = "Hola, quisiera información sobre Pronatación Pioneros Lautaro.") => `https://wa.me/${c.whatsapp}?text=${encodeURIComponent(text)}`;
export const fullAddress = (c: Contact) => `${c.address}. ${c.region}`;
export const shareText = (c: Contact) => `PRONATACIÓN Pioneros Lautaro\n${fullAddress(c)}`;
