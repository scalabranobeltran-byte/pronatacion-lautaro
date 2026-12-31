import { expect, test, type Page } from "@playwright/test";
import { acceptGear, fillGuest, go, guestBooking, login, mail, next, pickDay, pickSwimDay, q, sendProof, shot, slots } from "./util";

const onsite = (page: Page) => page.getByRole("radio", { name: /En el centro, con débito o crédito/ });
const find = async (page: Page) => (await q("select b.id, b.code, b.status::text, b.payment_method, to_char(b.expires_at at time zone 'America/Santiago','HH24:MI') until, to_char(x.starts_at at time zone 'America/Santiago','HH24:MI') start from bookings b join booking_sessions bs on bs.booking_id=b.id join sessions x on x.id=bs.session_id where public_token=$1", [page.url().split("/").pop()]))[0];
/** Nado libre de 1 hora, pagado al llegar. */
async function book(page: Page, who: string, skip: number) {
  await page.goto("/reservar?actividad=nado-libre&plan=NL-1H"); await pickSwimDay(page, skip); await slots(page).and(page.getByRole("radio", { name: /Disponible|Últimos cupos/ })).first().click(); await go(page);
  await fillGuest(page, mail(who)); await acceptGear(page); await go(page); await expect(page.getByRole("heading", { name: "¿Cómo quieres pagar?" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Transferencia bancaria/ })).toBeChecked(); await expect(page.getByRole("button", { name: "Confirmar y pagar" })).toBeVisible();
  await onsite(page).click(); await expect(onsite(page)).toBeChecked(); await expect(onsite(page)).toContainText(/Guardamos tu cupo hasta las \d\d:15|\d\d:\d\d/);
}

test("reservar en la página y pagar al llegar: cupo guardado, sin transferencia ni QR", async ({ page }, info) => {
  await book(page, "centro", 6); await shot(page, `${info.project.name}-pago-elegir`); await page.getByRole("button", { name: "Confirmar reserva" }).click(); await page.waitForURL(/\/reserva\//);
  const b = await find(page); expect(b).toMatchObject({ status: "pendiente_pago", payment_method: "presencial" }); expect(+b.until.slice(0, 2) * 60 + +b.until.slice(3) - (+b.start.slice(0, 2) * 60 + +b.start.slice(3))).toBe(15);
  await expect(page.getByRole("heading", { name: "¡Tu cupo está reservado!" })).toBeVisible(); await expect(page.getByText(`Paga $5.000 en recepción al llegar, con débito o crédito. Guardamos tu cupo hasta las ${b.until}.`)).toBeVisible(); await expect(page.getByText("Pagas en el centro")).toBeVisible();
  await expect(page.getByText(b.code).first()).toBeVisible(); await expect(page.getByText(/Transfiere/)).toHaveCount(0); await expect(page.getByRole("timer")).toHaveCount(0); await expect(page.getByLabel("Comprobante de transferencia")).toHaveCount(0); await expect(page.getByRole("img", { name: /Código QR/ })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "Cómo llegar" })).toBeVisible(); expect((await page.request.get(`${page.url()}/calendario.ics`)).status()).toBe(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await shot(page, `${info.project.name}-pago-reservado`);
  const [n] = await q("select payload from notifications where payload->>'code'=$1 and template='reserva_creada'", [b.code]); expect(n.payload.method).toBe("presencial");
  await page.getByRole("button", { name: "Cancelar reserva" }).click(); await page.getByRole("button", { name: "Sí, cancelar" }).click(); await expect(page.getByRole("heading", { name: "Reserva cancelada" })).toBeVisible(); expect((await find(page)).status).toBe("cancelada");
});

test("también en una clase individual; un plan mensual explica que se paga por transferencia o en recepción", async ({ page }) => {
  await page.goto("/reservar?actividad=agua-yoga"); await page.getByRole("button", { name: /Clase individual/ }).first().click(); await pickDay(page, 0); await page.getByRole("radio").and(page.locator(":enabled")).first().click(); await next(page, "Continuar").click();
  await fillGuest(page, mail("yoga")); await next(page, "Revisar resumen").click(); await onsite(page).click(); await acceptGear(page); await next(page, "Confirmar reserva").click(); await page.waitForURL(/\/reserva\//); expect(await find(page)).toMatchObject({ status: "pendiente_pago", payment_method: "presencial" });
  await page.goto("/reservar?actividad=nado-libre&plan=NL-FDS1"); await pickDay(page, 0); await page.getByRole("radio", { name: /12:30/ }).first().click(); await next(page, "Continuar").click();
  await fillGuest(page, mail("finde")); await next(page, "Revisar resumen").click(); await expect(page.getByText("También puedes contratar este plan en recepción y pagarlo con débito o crédito.")).toBeVisible(); await expect(onsite(page)).toHaveCount(0); await expect(next(page, "Reservar y transferir")).toBeVisible();
});

test("recepción cobra con débito en el panel y recién ahí aparece el QR", async ({ page, browser, isMobile }, info) => {
  test.skip(isMobile, "El panel se prueba en escritorio."); await book(page, "debito", 8); await page.getByRole("button", { name: "Confirmar reserva" }).click(); await page.waitForURL(/\/reserva\//); const b = await find(page);
  const a = await (await browser.newContext({ viewport: { width: 1360, height: 850 } })).newPage(); await login(a, "admin", "/admin/pagos"); await expect(a.getByRole("heading", { name: "Por cobrar en recepción" })).toBeVisible(); await shot(a, `${info.project.name}-pago-panel`);
  await a.locator("div.p-5", { hasText: b.code }).getByRole("button", { name: "Registrar pago" }).click(); const d = a.getByRole("dialog"); await expect(d.getByLabel(/medio/i)).toHaveValue("debito"); await expect(d.getByLabel("Monto cobrado")).toBeVisible(); await expect(d.getByText("Cóbralo primero en la máquina")).toBeVisible(); await shot(a, `${info.project.name}-pago-registrar`);
  await d.getByLabel("Número de operación de la máquina (opcional)").fill("004512"); await d.getByRole("button", { name: "Aprobar y confirmar reserva" }).click(); await expect(d).toBeVisible(); expect((await find(page)).status).toBe("pendiente_pago"); await d.getByLabel("Monto cobrado").fill("5000"); await d.getByRole("button", { name: "Aprobar y confirmar reserva" }).click(); await expect(d).toHaveCount(0); await expect(a.getByText(b.code).first()).toBeVisible();
  expect(await find(page)).toMatchObject({ status: "confirmada", payment_method: "debito" }); await page.reload(); await expect(page.getByRole("heading", { name: "¡Nos vemos en el agua!" })).toBeVisible(); await expect(page.getByRole("img", { name: /Código QR/ })).toBeVisible();
});

test("venta en recepción con tarjeta desde la reserva manual", async ({ page, isMobile }) => {
  test.skip(isMobile, "El panel se prueba en escritorio."); const e = mail("tarjeta"); await login(page, "admin", "/admin/reservas"); await page.getByRole("button", { name: "Reserva manual" }).click(); const d = page.getByRole("dialog");
  await d.getByLabel("Fecha o inicio").fill((await q("select (today_cl() + 7)::text d"))[0].d); await d.getByRole("radio").filter({ hasText: /cupos/ }).first().click(); await d.getByLabel("Nombre del cliente").fill("Persona Tarjeta"); await d.getByLabel("Teléfono").fill(`+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}`); await d.getByLabel("Correo").fill(e);
  await d.getByLabel("Pago", { exact: true }).selectOption("credito"); await d.getByLabel("Número de operación (opcional)").fill("77"); await shot(page, "manual-tarjeta"); await d.getByRole("button", { name: "Crear reserva" }).click();
  await expect.poll(async () => (await q("select b.status::text, p.method, p.bank_reference from bookings b join payments p on p.booking_id=b.id where contact_email=$1", [e]))[0]).toEqual({ status: "confirmada", method: "credito", bank_reference: "77" });
});

test("recepción aprueba una transferencia desde el panel, sin acceso a precios ni configuración", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "El panel se prueba en escritorio."); const token = await guestBooking(page, mail("transf")); await sendProof(page); const b = await find(page);
  const r = await (await browser.newContext({ viewport: { width: 1360, height: 850 } })).newPage(); await login(r, "recepcion", "/admin/pagos"); await r.locator("div.p-5", { hasText: b.code }).getByRole("button", { name: "Revisar pago" }).click(); const d = r.getByRole("dialog", { name: `Revisar ${b.code}` });
  await d.getByLabel("Monto recibido en la cuenta").fill("5000"); await d.getByLabel("Referencia o número de operación bancaria").fill("RC" + Date.now()); await d.getByRole("button", { name: "Aprobar y confirmar reserva" }).click(); await expect(d).toHaveCount(0);
  expect((await q("select status::text from bookings where public_token=$1", [token]))[0].status).toBe("confirmada"); await expect(r.locator('nav a[href="/admin/configuracion"]')).toHaveCount(0); await r.goto("/admin/configuracion"); await expect(r).toHaveURL(/sin-permiso/);
});
