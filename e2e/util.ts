import { expect, type Page } from "@playwright/test";
export { anon, q, pool, service } from "../tests/helpers";
export const mail = (p: string) => `${p}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@prueba.test`;
export const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };
export async function login(page: Page, user: string, to = "") {
  await page.goto("/ingresar" + (to ? `?volver=${to}` : "")); await page.getByLabel("Correo electrónico").fill(`${user}@demo.test`); await page.getByLabel("Contraseña").fill("Demo-2027!");
  await page.getByRole("button", { name: "Ingresar" }).click(); await page.waitForURL((u) => !u.pathname.startsWith("/ingresar"));
}
export const next = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).filter({ visible: true }).last();
export async function pickDay(page: Page, skip = 2) {
  // El calendario muestra de una vez todos los días reservables: basta esperar a que carguen los cupos.
  const enabled = page.locator('button[aria-pressed][aria-label*=", Disponible"]:not([disabled])');
  await expect(enabled.nth(skip)).toBeVisible(); await enabled.nth(skip).click();
}
/** La casilla parte desmarcada y sin ella no se puede reservar. */
export async function acceptGear(page: Page) { const c = page.getByRole("checkbox", { name: /Declaro conocer los implementos/ }); await expect(c).not.toBeChecked(); await c.check(); }
export const slots = (page: Page) => page.getByRole("radiogroup", { name: "Horario" }).getByRole("radio");
/** Días de la cinta de nado libre con cupos. */
export async function pickSwimDay(page: Page, skip: number) { const d = page.locator('[data-dia][aria-label*=", Disponible"]:not([disabled])'); await expect(d.nth(skip)).toBeVisible(); await d.nth(skip).click(); }
export async function fillGuest(page: Page, email: string) { await page.getByLabel("Nombre completo").fill("Persona Prueba"); await page.getByLabel("Teléfono").fill(`+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}`); await page.getByLabel("Correo electrónico").fill(email); }
export const go = (page: Page) => page.locator("[data-barra]").getByRole("button").click();
/** Reserva como invitado un pase de 1 hora y devuelve el token de la reserva. */
export async function guestBooking(page: Page, email: string) {
  await page.goto("/reservar?actividad=nado-libre&plan=NL-1H"); await pickSwimDay(page, Math.floor(Math.random() * 6) + 3); await slots(page).and(page.getByRole("radio", { name: /Disponible|Últimos cupos/ })).first().click(); await go(page);
  await fillGuest(page, email); await acceptGear(page); await go(page); await expect(page.getByRole("heading", { name: "Revisa tu reserva" })).toBeVisible();
  const b = page.getByRole("button", { name: "Confirmar y pagar" }); await expect(b).toBeEnabled(); await b.click(); await page.waitForURL(/\/reserva\//);
  return page.url().split("/").pop()!;
}
export async function sendProof(page: Page) { await page.getByLabel("Comprobante de transferencia").setInputFiles({ name: `c${Math.random()}.png`, mimeType: "image/png", buffer: png() }); await page.getByRole("button", { name: "Enviar comprobante" }).click(); await expect(page.getByRole("heading", { name: "¡Hemos recibido tu reserva!" })).toBeVisible(); }
import zlib from "node:zlib";
/** PNG válido y distinto en cada llamada. */
function png() {
  const chunk = (t: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([l, b, c]); };
  const h = Buffer.alloc(13); h.writeUInt32BE(64, 0); h.writeUInt32BE(64, 4); h[8] = 8; h[9] = 2; const raw = Buffer.alloc(64 * (64 * 3 + 1)); for (let i = 0; i < raw.length; i++) raw[i] = i % 193 ? Math.random() * 255 : 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", h), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
