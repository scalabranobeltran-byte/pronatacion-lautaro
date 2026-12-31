import { afterAll, describe, expect, it } from "vitest";
import { embedGap, embedLink, embedUrl, googleUrl, parseCoords, placeLink, routeLink, toContact, waLink, wazeLink } from "@/lib/contact";
import { hoursOf } from "@/lib/hours";
import { render } from "@/lib/notifications/templates";
import { locationSchema } from "@/lib/schemas";
import { anon, as, pool, q } from "./helpers";
import type { Schedule } from "@/lib/types";
afterAll(() => pool.end());
/** Punto inventado solo para probar. El del centro lo ingresa la administración. */
const PIN = { lat: -38.6, lng: -72.5 };
const sc = (weekdays: number[], start_time: string, end_time: string, on_holidays = false, extra = {}) => ({ weekdays, start_time, end_time, on_holidays, course_id: null, week_of_month: null, ...extra }) as Schedule;

describe("Ubicación", () => {
  it("sin punto confirmado no hay mapa ni rutas", () => {
    for (const v of [null, {}, { lat: null, lng: null }, { lat: -38.6 }, { lat: -72.5, lng: -38.6 }, { lat: 38.6, lng: 72.5 }]) { const c = toContact(v); expect([routeLink(c), wazeLink(c), embedLink(c), placeLink(c)]).toEqual([null, null, null, null]); }
  });
  it("con punto arma ruta, Waze y mapa hacia esas coordenadas", () => {
    const c = toContact(PIN);
    expect(new URL(routeLink(c)!).searchParams.get("destination")).toBe("-38.6,-72.5"); expect(new URL(wazeLink(c)!).searchParams.get("ll")).toBe("-38.6,-72.5"); expect(new URL(wazeLink(c)!).searchParams.get("navigate")).toBe("yes"); expect(new URL(embedLink(c)!).searchParams.get("q")).toBe("-38.6,-72.5");
    expect(waLink(c, "¿Hola & chao?")).toBe("https://wa.me/56987830972?text=%C2%BFHola%20%26%20chao%3F");
  });
  it("solo acepta enlaces de Google Maps y Waze", () => {
    expect(googleUrl("https://maps.app.goo.gl/abc123")).toBeTruthy(); expect(googleUrl("https://www.google.com/maps/place/X")).toBeTruthy();
    for (const u of ["javascript:alert(1)", "http://www.google.com/maps", "https://google.com.malo.test/maps", "https://www.google.com/url?q=https://malo.test", "https://malo.test/maps", "https://u@www.google.com/maps"]) expect(googleUrl(u), u).toBeNull();
    expect(embedUrl('<iframe src="https://www.google.com/maps/embed?pb=!1m18&amp;x=1" width="600"></iframe>')).toBe("https://www.google.com/maps/embed?pb=!1m18&x=1"); expect(embedUrl('<iframe src="https://malo.test/maps/embed"></iframe>')).toBeNull();
  });
  it("lee coordenadas pegadas", () => {
    for (const s of ["-38.6, -72.5", "(-38.6, -72.5)", "-38,6; -72,5", "https://www.google.com/maps/place/X/@-38.1,-72.1,17z/data=!3d-38.6!4d-72.5", "https://www.google.com/maps?q=-38.6,-72.5"]) expect(parseCoords(s), s).toEqual(PIN);
    expect(parseCoords("https://maps.app.goo.gl/abc")).toBeNull();
  });
  it("valida el formulario y normaliza WhatsApp e Instagram", () => {
    const ok = { address: "Camino Quilacura, km 8, Lautaro", region: "La Araucanía", lat: "-38,6", lng: "-72.5", maps_url: "", waze_url: "", embed_url: "", whatsapp: "+56 9 8783 0972", instagram: "https://www.instagram.com/pronatacion_pioneros/", directions: "" };
    expect(locationSchema.parse(ok)).toMatchObject({ ...PIN, whatsapp: "56987830972", instagram: "pronatacion_pioneros", maps_url: null, directions: null });
    for (const bad of [{ lng: "" }, { lat: "38.6" }, { lat: "abc" }, { maps_url: "https://malo.test" }, { waze_url: "https://malo.test" }, { whatsapp: "123" }, { instagram: "a b" }, { address: "" }, { embed_url: "https://www.google.com/maps/embed?pb=!1m3!1d9000!2d-72.1!3d-38.9" }]) expect(locationSchema.safeParse({ ...ok, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
  it("el punto del centro calza con su mapa insertado y su enlace oficial", async () => {
    const c = toContact((await q("select value from settings where key='contact'"))[0].value); expect([c.lat, c.lng]).toEqual([-38.5917763, -72.3910364]); expect(embedGap(c.embed_url, c.lat!, c.lng!)).toBe(0); expect(embedLink(c)).toContain("0x966b35000e3678d7"); expect(placeLink(c)).toBe("https://maps.app.goo.gl/L7eKMuRD2TFVKtLu7");
    expect(new URL(routeLink(c)!).searchParams.get("destination")).toBe("-38.5917763,-72.3910364"); expect(new URL(wazeLink(c)!).searchParams.get("ll")).toBe("-38.5917763,-72.3910364");
  });
  it("los correos de confirmación llevan la ruta solo si hay punto", () => {
    const p = { name: "Ana <b>", code: "X1", activity: "Nado libre", plan: "1 hora", date: "2027-01-05T10:00:00Z", token: "t" }, sin = render("pago_aprobado", p, toContact(null))!, con = render("pago_aprobado", p, toContact(PIN))!;
    expect(sin.html).toContain("Camino Quilacura, km 8, Lautaro"); expect(sin.html + sin.text).not.toMatch(/google\.com\/maps/);
    expect(con.html).toContain("Cómo llegar con Google Maps"); expect(con.html).toContain("destination=-38.6%2C-72.5"); expect(con.html).not.toContain("Ana <b>"); expect(con.text).toMatch(/Google Maps: https:\/\/www\.google\.com\/maps/);
    expect(render("pago_rechazado", { ...p, reason: "x" }, toContact(PIN))!.html).not.toMatch(/google\.com\/maps/);
  });
  it("es pública para leer y solo la administración puede cambiarla", async () => {
    expect((await anon().from("settings").select("value").eq("key", "contact").single()).data!.value.address).toBeTruthy();
    for (const u of ["cliente", "recepcion"]) { const { data } = await (await as(u)).from("settings").update({ label: "x" }).eq("key", "contact").select("key"); expect(data ?? []).toEqual([]); }
    expect((await q("select label from settings where key='contact'"))[0].label).toBe("Ubicación y contacto");
  });
});
describe("Horario de atención", () => {
  // 2027-01-04 es lunes
  const list = [sc([1, 2, 3, 4, 5], "06:30:00", "12:10:00"), sc([1, 2, 3, 4, 5], "12:20:00", "20:20:00"), sc([6, 7], "09:00:00", "13:30:00", true), sc([6], "07:00:00", "08:00:00", false, { week_of_month: 1 }), sc([7], "05:00:00", "06:00:00", false, { course_id: "c" })];
  it("agrupa los días y no cuenta cursos ni eventos de una vez al mes", () => expect(hoursOf(list, [], "2027-01-04", "10:00").week).toEqual([{ days: "Lunes a viernes", hours: "06:30 a 20:20" }, { days: "Sábado, domingo y festivos", hours: "09:00 a 13:30" }]));
  it("indica si está abierto y cuándo vuelve a abrir", () => {
    const at = (d: string, t: string, sp: object[] = []) => hoursOf(list, sp, d, t).status;
    expect(at("2027-01-04", "10:00")).toEqual({ open: true, text: "Abierto ahora, hasta las 20:20." }); expect(at("2027-01-04", "05:00")!.text).toBe("Hoy abrimos a las 06:30."); expect(at("2027-01-04", "21:00")!.text).toBe("Cerrado por hoy. Mañana abrimos a las 06:30.");
    expect(at("2027-01-04", "10:00", [{ date: "2027-01-04", kind: "cierre", start_time: null, reason: "Mantención" }])).toEqual({ open: false, text: "Hoy no abrimos (Mantención). Mañana abrimos a las 06:30." });
    expect(at("2027-01-04", "15:00", [{ date: "2027-01-04", kind: "feriado", start_time: null, reason: "Feriado" }])!.open).toBe(false);
    const cut = [{ date: "2027-01-04", kind: "cierre", start_time: "10:00:00", end_time: "11:00:00", reason: "Corte de agua" }];
    expect(at("2027-01-04", "10:30", cut)).toEqual({ open: false, text: "Cerrado en este momento. Volvemos a abrir a las 11:00." }); expect(at("2027-01-04", "09:00", cut)!.text).toBe("Abierto ahora, hasta las 10:00.");
  });
  it("una pausa larga entre bloques se muestra y no figura como abierto", () => { const h = hoursOf([sc([1], "07:00:00", "12:00:00"), sc([1], "16:00:00", "20:00:00")], [], "2027-01-04", "14:00"); expect(h.week[0].hours).toBe("07:00 a 12:00 y 16:00 a 20:00"); expect(h.status).toEqual({ open: false, text: "Cerrado en este momento. Volvemos a abrir a las 16:00." }); });
  it("muestra el sábado aparte cuando atiende más horas que el domingo", () => expect(hoursOf([...list, sc([6], "13:40:00", "14:40:00"), sc([6], "14:50:00", "15:50:00"), sc([6], "16:00:00", "17:00:00")], [], "2027-01-04", "10:00").week.slice(1)).toEqual([{ days: "Sábado", hours: "09:00 a 17:00" }, { days: "Domingo y festivos", hours: "09:00 a 13:30" }]));
  it("avisa feriados y cierres próximos", () => expect(hoursOf(list, [{ date: "2027-01-06", kind: "feriado", start_time: null, reason: "Feriado" }], "2027-01-04", "10:00").notices).toEqual(["Miércoles, 6 de enero, Feriado: 09:00 a 13:30."]));
  it("sin horarios activos no inventa uno", () => expect(hoursOf([], [], "2027-01-04", "10:00")).toEqual({ week: [], status: null, notices: [] }));
});
