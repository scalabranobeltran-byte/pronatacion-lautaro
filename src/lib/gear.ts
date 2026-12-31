/** Implementos de uso obligatorio: única fuente para el sitio, la reserva y los correos. Se editan en Administración → Cursos de verano → Implementos. */
export const GEAR_ICONS = { gorro: "Gorro", lentes: "Lentes", sandalias: "Sandalias", traje: "Traje de baño", toalla: "Toalla", botella: "Botella de agua" } as const;
export type GearIcon = keyof typeof GEAR_ICONS;
export type GearItem = { icon: GearIcon; name: string; text: string; active: boolean };
export type Gear = { title: string; subtitle: string; closing: string; items: GearItem[]; also: string[] };
/** Respaldo si la base no responde: mismo contenido inicial de la migración. */
const BASE: Gear = {
  title: "¿Todo listo para entrar al agua?", subtitle: "Para disfrutar de una experiencia cómoda y segura, recuerda traer tus implementos de uso obligatorio.", closing: "¡Prepara tus implementos y nos vemos en el agua!",
  items: [
    { icon: "gorro", name: "Gorro de natación", text: "Ayuda a mantener la higiene de nuestra piscina.", active: true },
    { icon: "lentes", name: "Lentes de natación", text: "Protege tus ojos y disfruta de una mejor visión bajo el agua.", active: true },
    { icon: "sandalias", name: "Hawaianas o sandalias", text: "Úsalas en las zonas de circulación fuera de la piscina.", active: true },
  ], also: ["Traje de baño", "Toalla", "Hidratación"],
};
export const GEAR_DECLARATION = "Declaro conocer los implementos de uso obligatorio para ingresar a la piscina.";
/** Interpreta la configuración guardada. `all` incluye los implementos desactivados (para el panel). */
export function toGear(v: unknown, all = false): Gear {
  const g = (v && typeof v === "object" ? v : null) as Partial<Record<keyof Gear, unknown>> | null; if (!g || !Array.isArray(g.items)) return BASE;
  const text = (x: unknown, d = "") => (typeof x === "string" && x.trim() ? x.trim() : d);
  const items = (g.items as Partial<GearItem>[]).map((i) => ({ icon: (i?.icon && i.icon in GEAR_ICONS ? i.icon : "gorro") as GearIcon, name: text(i?.name), text: text(i?.text), active: i?.active !== false })).filter((i) => i.name && (all || i.active));
  return { title: text(g.title, BASE.title), subtitle: text(g.subtitle), closing: text(g.closing), items, also: Array.isArray(g.also) ? g.also.map((x) => text(x)).filter(Boolean) : [] };
}
/** "gorro, lentes y sandalias", con "e" cuando corresponde. */
export const listText = (l: string[]) => { const x = l.map((s) => s.toLowerCase()), last = x.at(-1) ?? ""; return x.length < 2 ? last : `${x.slice(0, -1).join(", ")} ${/^h?i(?!e)/.test(last) ? "e" : "y"} ${last}`; };
/** Frase completa para la página de preguntas y los correos. */
export const gearText = (g: Gear) => `${g.items.length ? `Son de uso obligatorio: ${listText(g.items.map((i) => i.name))}.` : ""}${g.also.length ? ` Trae también ${listText(g.also)}.` : ""}`.trim();
