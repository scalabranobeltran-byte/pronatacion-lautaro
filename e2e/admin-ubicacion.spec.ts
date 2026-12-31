import { devices, expect, test, type Page } from "@playwright/test";
import { login, pool, q } from "./util";
/* Un solo dato alimenta todo el sitio: estas pruebas van en orden y al final restauran el valor original. El punto es inventado solo para probar. */
test.describe.configure({ mode: "serial" });
const LAT = "-38.6", LNG = "-72.5"; let before: unknown;
const { defaultBrowserType: _a, ...pixel } = devices["Pixel 7"], { defaultBrowserType: _b, ...iphone } = devices["iPhone 14"];
const VIEWS = { computador: { viewport: { width: 1360, height: 850 } }, Android: pixel, iPhone: iphone };
const set = (v: object) => q("update settings set value = value || $1::jsonb where key='contact'", [JSON.stringify(v)]);
const google = (page: Page) => page.context().route("https://www.google.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>mapa</title><body style='background:#cde'>Mapa de prueba" }));
test.beforeAll(async () => { before = (await q("select value from settings where key='contact'"))[0].value; });
test.afterAll(async () => { await pool.query("update settings set value=$1 where key='contact'", [JSON.stringify(before)]); });

test("sin punto exacto no muestra mapa ni rutas y avisa al administrador", async ({ page }) => {
  await set({ lat: null, lng: null, maps_url: null, waze_url: null, embed_url: null }); await page.goto("/como-llegar");
  await expect(page.getByRole("heading", { level: 1, name: "¡Estamos más cerca de lo que imaginas!" })).toBeVisible(); await expect(page.getByText("Pronto verás aquí el mapa.")).toBeVisible(); await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Google Maps|Waze/ })).toHaveCount(0); await expect(page.getByRole("link", { name: "Consultar por WhatsApp" }).first()).toBeVisible();
  await login(page, "admin", "/admin"); await page.getByRole("link", { name: "Ingresar ubicación" }).click(); await expect(page.getByText("Falta el punto exacto.")).toBeVisible();
});
test("guardar el punto en el panel lo publica en todo el sitio", async ({ page }) => {
  await google(page); await login(page, "admin", "/admin/configuracion?ver=ubicacion"); const save = page.getByRole("button", { name: "Guardar ubicación y contacto" });
  await page.getByLabel(/^Enlace de Waze/).fill("https://malo.test/x"); await save.click(); await expect(page.getByText("El enlace de Waze no es válido.")).toBeVisible(); await page.getByLabel(/^Enlace de Waze/).fill("");
  await page.getByLabel(/^Pegar punto/).fill("-33.4, -70.6"); await expect(page.getByText("Ese punto queda fuera de La Araucanía.")).toBeVisible(); await page.getByLabel(/^Pegar punto/).fill(`${LAT}, ${LNG}`);
  await expect(page.getByLabel("Latitud", { exact: true })).toHaveValue(LAT); await expect(page.locator("iframe")).toBeVisible(); await page.getByLabel(/^Indicaciones para llegar/).fill("Indicación de prueba"); await save.click(); await expect(page.getByText("Ubicación y contacto actualizados")).toBeVisible();
  expect((await q("select value->>'lat' lat from settings where key='contact'"))[0].lat).toBe(LAT);
  for (const url of ["/", "/como-llegar", "/contacto", "/actividades/cursos-intensivos"]) { await page.goto(url); const s = page.locator("#como-llegar"); await expect(s.getByRole("link", { name: "Cómo llegar con Google Maps" }), url).toHaveAttribute("href", /destination=-38\.6%2C-72\.5/); await expect(s.getByText("Indicación de prueba")).toBeVisible(); }
  await page.goto("/"); expect(await page.locator("main > section, main > div > section").last().getAttribute("id")).toBe("como-llegar");
});
for (const [name, device] of Object.entries(VIEWS)) test(`mapa y botones en ${name}`, async ({ browser }) => {
  const ctx = await browser.newContext({ ...device, baseURL: "http://localhost:3000", locale: "es-CL" }), page = await ctx.newPage(), errors: string[] = []; page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await google(page); await ctx.route(/wa\.me|waze\.com/, (r) => r.fulfill({ contentType: "text/html", body: "ok" })); await page.goto("/como-llegar");
  const wide = name === "computador", s = page.locator("#como-llegar"), frame = s.locator("iframe"); await frame.scrollIntoViewIfNeeded(); await expect(page.frameLocator("#como-llegar iframe").getByText("Mapa de prueba")).toBeVisible(); await expect(frame).toHaveAttribute("loading", "lazy");
  const info = (await s.locator("address").boundingBox())!, map = (await frame.boundingBox())!; expect(map.height).toBeGreaterThanOrEqual(wide ? 400 : 298);
  if (wide) { expect(map.x).toBeGreaterThan(info.x + info.width); expect(map.width / (map.width + info.width)).toBeCloseTo(0.6, 1); } else { expect(map.y).toBeGreaterThan(info.y + info.height); expect(map.width).toBeGreaterThan(page.viewportSize()!.width - 48); }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(s.getByRole("link", { name: "Abrir en Waze" })).toHaveAttribute("href", /^https:\/\/waze\.com\/ul\?ll=-38\.6%2C-72\.5&navigate=yes/);
  await expect(s.getByRole("link", { name: "Consultar por WhatsApp" })).toHaveAttribute("href", `https://wa.me/56987830972?text=${encodeURIComponent("Hola, voy camino a PRONATACIÓN Pioneros Lautaro. ¿Me podrían ayudar con las indicaciones para llegar?")}`);
  for (const b of await s.locator(".grid > a, .grid > button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(s.getByText(/Lunes a viernes/)).toBeVisible(); await expect(s.getByText(/abrimos|Abierto|Cerrado/i).first()).toBeVisible();
  await s.getByRole("button", { name: "Ampliar mapa" }).click(); const big = page.getByRole("dialog", { name: "Mapa ampliado" }), vp = page.viewportSize()!; const bb = (await big.boundingBox())!; expect([bb.x, bb.y, bb.width, bb.height]).toEqual([0, 0, vp.width, vp.height]);
  if (wide) await page.keyboard.press("Escape"); else await page.getByRole("button", { name: "Cerrar mapa" }).click(); await expect(big).toHaveCount(0);
  // Compartir: menú del teléfono cuando existe; si no, WhatsApp.
  await page.evaluate(() => { Object.defineProperty(navigator, "share", { configurable: true, value: async (d: unknown) => { (window as never as { d: unknown }).d = d; } }); }); await s.getByRole("button", { name: "Compartir ubicación" }).click();
  expect(await page.evaluate(() => (window as never as { d: { text: string; url: string } }).d)).toMatchObject({ text: expect.stringContaining("Camino Quilacura, km 8, Lautaro"), url: expect.stringContaining("google.com/maps") });
  await page.evaluate(() => Object.defineProperty(navigator, "share", { configurable: true, value: undefined })); const [wa] = await Promise.all([ctx.waitForEvent("page"), s.getByRole("button", { name: "Compartir ubicación" }).click()]); expect(decodeURIComponent(wa.url())).toMatch(/wa\.me.*google\.com\/maps/s);
  // Menú de navegación
  if (!wide) await page.getByRole("button", { name: /menú/i }).first().click(); await expect(page.getByRole("link", { name: "Cómo llegar", exact: true }).filter({ visible: true }).first()).toHaveAttribute("href", "/como-llegar");
  expect(errors).toEqual([]); await ctx.close();
});
test("menú y botones caben en todos los anchos", async ({ page }) => {
  await login(page, "admin", "/admin"); for (const w of [320, 768, 1024, 1180, 1279, 1280, 1440]) { await page.setViewportSize({ width: w, height: 700 }); await page.goto("/como-llegar"); expect((await page.locator("header").first().boundingBox())!.height, String(w)).toBeLessThanOrEqual(80); const bad = await page.evaluate(() => [...document.querySelectorAll("header a, header button, #como-llegar a, #como-llegar button")].map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() })).filter(({ r }) => r.width && (r.height > 56 || r.right > innerWidth - 8)).map(({ t, r }) => `${t} ${r.height} ${r.right}`)); expect(bad, String(w)).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), String(w)).toBeLessThanOrEqual(0); }
});
test("la reserva confirmada muestra la tarjeta de llegada; la pendiente, no", async ({ page }) => {
  await google(page); const [ok] = await q("select public_token t from bookings where status='confirmada' and period_end >= today_cl() order by created_at limit 1"), [no] = await q("select public_token t from bookings where status in ('pendiente_validacion','rechazada','cancelada','expirada') limit 1");
  await page.goto(`/reserva/${ok.t}`); const card = page.locator("div", { has: page.getByRole("heading", { name: "¡Te esperamos en PRONATACIÓN!" }) }).last().locator(".."); await expect(card).toBeVisible();
  for (const t of ["Horario", "Actividad", "Camino Quilacura, km 8, Lautaro"]) await expect(card.getByText(t).first(), t).toBeVisible();
  for (const t of ["¿Todo listo para entrar al agua?", "Gorro de natación", "Lentes de natación", "Hawaianas o sandalias"]) await expect(page.getByText(t).first(), t).toBeVisible(); await expect(page.locator("main")).toContainText(/traje de baño/i); await expect(page.locator("main")).toContainText(/toalla/i);
  await expect(card.getByRole("link", { name: "Cómo llegar" })).toHaveAttribute("href", /destination=-38\.6%2C-72\.5/); if (no) { await page.goto(`/reserva/${no.t}`); await expect(page.getByText("Código de reserva")).toBeVisible(); await expect(page.getByText("¡Te esperamos en PRONATACIÓN!")).toHaveCount(0); }
});
