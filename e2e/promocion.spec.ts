import { expect, test, type Page } from "@playwright/test";
import { guestBooking, login, mail, q } from "./util";
/* Cambia la promoción de todo el sitio: corre sola, al final. */
const KEY = "nado-4x5", site = async (page: Page, n: number) => { await page.goto("/reservar?actividad=nado-libre"); for (let i = 1; i < n; i++) await page.getByRole("button", { name: "Agregar persona" }).click(); };
test.afterAll(async () => { await q("update promotions set active=true, starts_on=null, ends_on=null, max_uses=null, max_uses_per_customer=null, max_free_people=null, plan_ids=(select array_agg(id order by sort) from plans where code in ('NL-1H','NL-2H')) where key=$1", [KEY]); });
test("administración enciende, limita y apaga la promoción de grupo", async ({ page }) => {
  await login(page, "admin", "/admin/promociones"); const sw = page.getByRole("switch", { name: "Ofrecer la promoción en las reservas" }), save = async (msg: RegExp) => { await page.getByRole("button", { name: "Guardar promoción" }).click(); await expect(page.getByText(msg)).toBeVisible(); };
  await expect(sw).toBeChecked(); await expect(page.getByText("$25.000")).toBeVisible(); await expect(page.getByText("$20.000")).toBeVisible();
  await sw.uncheck({ force: true }); await save(/No se ofrece a los clientes/); await expect(page.getByText("Desactivada")).toBeVisible();
  await site(page, 4); await expect(page.locator("[data-total]")).toHaveText("$20.000"); await expect(page.getByText(/Invita a una persona más/)).toHaveCount(0); await page.getByRole("button", { name: "Agregar persona" }).click(); await expect(page.locator("[data-total]")).toHaveText("$25.000");
  await page.goto("/admin/promociones"); await sw.check({ force: true }); await page.getByRole("checkbox", { name: "Pase 2 horas" }).uncheck(); await page.getByLabel("Entradas gratis por reserva").fill("1"); await save(/Ya se ofrece/);
  await site(page, 5); await expect(page.locator("[data-total]")).toHaveText("$20.000"); await page.getByRole("radio", { name: /^2 horas/i }).click(); await expect(page.locator("[data-total]")).toHaveText("$40.000"); await page.getByRole("radio", { name: /^1 hora/i }).click(); for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Agregar persona" }).click(); await expect(page.locator("[data-total]")).toHaveText("$45.000");
  await page.goto("/admin/promociones"); await page.getByLabel("Vigente desde").fill("2027-12-10"); await page.getByLabel("Vigente hasta").fill("2027-12-01"); await save(/igual o posterior al inicio/); await page.getByLabel("Vigente hasta").fill("2027-12-20"); await save(/Ya se ofrece/); await expect(page.getByText(/Comienza el/)).toBeVisible();
  await site(page, 5); await expect(page.locator("[data-total]")).toHaveText("$25.000");
});
test("la regla de sesiones del plan se guarda como sí o no", async ({ page }) => {
  await login(page, "admin", "/admin/configuracion"); const c = page.getByRole("checkbox", { name: /Usar sesiones del plan en otro horario/ }); await expect(c).toBeChecked(); await c.uncheck(); await page.getByRole("button", { name: "Guardar reglas" }).click(); await expect(page.getByText("Configuración guardada.")).toBeVisible(); expect((await q("select value from settings where key='plan_sessions_online'"))[0].value).toBe(false);
  await c.check(); await page.getByRole("button", { name: "Guardar reglas" }).click(); await expect.poll(async () => (await q("select value from settings where key='plan_sessions_online'"))[0].value).toBe(true);
});
test("si se le quita el permiso de aprobar, recepción solo cobra con tarjeta", async ({ page, browser }) => {
  await q("delete from role_permissions where role='recepcion' and permission='pagos.aprobar'"); try {
    const token = await guestBooking(page, mail("tarjetas")); const [b] = await q("update bookings set payment_method='presencial' where public_token=$1 returning code", [token]);
    const r = await (await browser.newContext({ viewport: { width: 1360, height: 850 } })).newPage(); await login(r, "recepcion", "/admin/pagos"); await expect(r.getByRole("heading", { name: "Por cobrar en recepción" })).toBeVisible(); await expect(r.getByRole("button", { name: "Revisar pago" })).toHaveCount(0);
    await r.locator("div.p-5", { hasText: b.code }).getByRole("button", { name: "Registrar pago" }).click(); const d = r.getByRole("dialog", { name: `Cobrar ${b.code}` }); expect(await d.getByLabel("Medio de pago").locator("option").allTextContents()).toEqual(["Débito", "Crédito"]); await expect(d.getByRole("button", { name: "Rechazar" })).toHaveCount(0);
    await d.getByLabel("Medio de pago").selectOption("credito"); await d.getByLabel("Monto cobrado").fill("5000"); await d.getByRole("button", { name: "Aprobar y confirmar reserva" }).click(); await expect(d).toHaveCount(0); expect((await q("select status::text, payment_method from bookings where public_token=$1", [token]))[0]).toEqual({ status: "confirmada", payment_method: "credito" });
    await r.goto("/admin/reservas"); await r.getByRole("button", { name: "Reserva manual" }).click(); expect((await r.getByRole("dialog").getByLabel("Pago", { exact: true }).locator("option").allTextContents()).filter((x) => /cobrad|recibid|verificad/.test(x))).toEqual(["Débito cobrado", "Crédito cobrado"]);
  } finally { await q("insert into role_permissions (role, permission) values ('recepcion','pagos.aprobar') on conflict do nothing"); }
});
