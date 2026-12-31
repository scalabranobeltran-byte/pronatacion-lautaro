import { expect, test } from "@playwright/test";
import { acceptGear, fillGuest, go, guestBooking, login, mail, pickDay, pickSwimDay, q, shot, slots } from "./util";
test("buscar en la portada lleva a nado libre con la fecha y las personas elegidas", async ({ page }) => {
  const day = new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10); await page.goto("/"); await page.getByLabel("Fecha").fill(day); await page.getByLabel("Personas").selectOption("2"); await page.getByRole("button", { name: "Buscar disponibilidad" }).click(); await page.waitForURL(/reservar\?actividad=nado-libre/);
  await expect(page.locator(`[data-dia="${day}"]`)).toHaveAttribute("aria-pressed", "true"); await expect(page.locator("[data-barra]")).toContainText("2 personas"); await expect(page.locator("[data-total]")).toHaveText("$10.000");
});
test("con señal lenta, la fecha elegida antes de que termine de cargar la portada no se pierde", async ({ page }) => {
  let free = () => {}; const wait = new Promise<void>((r) => { free = r; }); await page.route(/_next\/static\/.*\.js/, async (r) => { await wait; await r.continue(); });
  const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10); await page.goto("/", { waitUntil: "commit" }); await page.getByLabel("Fecha").fill(day); await page.getByLabel("Personas").selectOption("3"); free(); await page.waitForLoadState("load"); await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Buscar disponibilidad" }).click(); await page.waitForURL(new RegExp(`reservar\\?actividad=nado-libre&fecha=${day}&personas=3`));
});
test("los planes de convenio no se muestran sin validación", async ({ page }) => {
  for (const u of ["/planes", "/reservar", "/convenios"]) { await page.goto(u); await expect(page.locator("body")).not.toContainText("$56.000"); await expect(page.locator("body")).not.toContainText("Cursos grupales de convenio"); }
});
test("la escuela formativa exige evaluación aprobada", async ({ page }, info) => {
  await login(page, "cliente", "/reservar?actividad=escuela-formativa"); await page.getByRole("button", { name: /2 veces por semana/ }).click();
  await expect(page.getByRole("button", { name: /Benjamín Demo · falta evaluación/ })).toBeDisabled(); await page.getByRole("button", { name: "Martina Demo" }).click(); await pickDay(page, 1); await page.getByRole("radio").first().click();
  await expect(page.getByText(/sesiones con cupo asegurado|Hay sesiones sin cupo/)).toBeVisible(); await shot(page, `${info.project.name}-escuela`);
});
test("los formularios públicos llegan a la base de datos", async ({ page }) => {
  const e = mail("contacto"); await page.goto("/contacto"); await page.getByLabel("Nombre").fill("Persona Prueba"); await page.getByLabel("Correo electrónico").fill(e); await page.getByLabel("Teléfono").fill(`+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}`); await page.getByLabel("Mensaje").fill("¿Tienen clases para principiantes?"); await page.getByRole("button", { name: "Enviar mensaje" }).click();
  await expect(page.getByText(/recibimos tu mensaje/i)).toBeVisible(); expect((await q("select 1 from contact_messages where email=$1", [e])).length).toBe(1);
  const e2 = mail("club"); await page.goto("/arriendo"); await page.getByLabel("Club, equipo o institución").fill("Club Prueba"); await page.getByLabel("Cantidad total de personas").fill("7"); await page.getByRole("button", { name: "Mar", exact: true }).click(); await page.getByLabel("Persona de contacto").fill("Entrenador Prueba"); await page.getByLabel("Correo electrónico").fill(e2); await page.getByLabel("Teléfono").fill(`+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}`); await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect.poll(async () => (await q("select 1 from rental_requests where contact_email=$1", [e2])).length).toBe(1);
});
test("una reserva pendiente se puede cancelar y libera el cupo", async ({ page }) => {
  const token = await guestBooking(page, mail("cancela")); await page.getByRole("button", { name: "Cancelar reserva" }).click(); await page.getByRole("button", { name: "Sí, cancelar" }).click(); await expect(page.getByRole("heading", { name: "Reserva cancelada" })).toBeVisible();
  expect((await q("select status::text from bookings where public_token=$1", [token]))[0].status).toBe("cancelada");
});
test("cuenta: registro, verificación y panel personal", async ({ page }, info) => {
  const e = mail("nueva"); await page.goto("/registro"); await page.getByLabel("Nombre completo").fill("Cuenta Prueba"); await page.getByLabel("Correo electrónico").fill(e); await page.getByLabel("Teléfono").fill(`+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}`); await page.getByLabel("Contraseña").fill("Clave-segura-1"); await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText(/Te enviamos un correo/)).toBeVisible(); let link = "";
  await expect.poll(async () => { const m = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:"${e}"`)}`)).json(); if (!m.messages?.length) return ""; const b = await (await fetch(`http://127.0.0.1:54324/api/v1/message/${m.messages[0].ID}`)).json(); return (link = (b.HTML.match(/href="([^"]+)"/)?.[1] ?? "").replaceAll("&amp;", "&")); }).toContain("http");
  await page.goto(link); await page.waitForURL(/mi-cuenta/); await expect(page.getByText(/Hola, Cuenta/)).toBeVisible();
  await page.goto("/mi-cuenta/familia"); await shot(page, `${info.project.name}-familia`); await page.goto("/admin"); await expect(page).not.toHaveURL(/\/admin$/);
});
test("el calendario muestra seguidos todos los días reservables, aunque cambie el mes", async ({ page }) => {
  await page.goto("/reservar?actividad=hidrogimnasia"); await page.getByRole("button", { name: /Clase individual|1 clase|Pase/ }).first().click(); const days = page.locator("button[aria-pressed][aria-label]").filter({ hasText: /^\D*\d/ });
  await expect(page.locator('button[aria-label*=", Disponible"]').first()).toBeVisible();
  const f = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", weekday: "long", day: "numeric", month: "long" }), day = (n: number) => f.format(new Date(Date.now() + n * 864e5));
  await expect(days).toHaveCount(31); await expect(days.first()).toHaveAttribute("aria-label", new RegExp("^" + day(0))); await expect(days.last()).toHaveAttribute("aria-label", new RegExp("^" + day(30)));
  await expect(page.getByRole("button", { name: "Fechas siguientes" })).toHaveCount(0);
});
test("WhatsApp siempre está a la vista y en celular no tapa contenido", async ({ page, isMobile }) => {
  await page.goto("/"); const wa = page.getByRole("link", { name: /Escribir por WhatsApp/ }).filter({ visible: true }); await expect(wa).toHaveCount(1);
  if (isMobile) await expect(page.locator("header").getByRole("link", { name: /Escribir por WhatsApp/ })).toBeVisible();
});
/** La peor falla posible: el centro guarda la reserva, pero la respuesta se pierde en el camino. */
test("se corta la señal al confirmar: avisa, y al presionar de nuevo no se duplica", async ({ page }) => {
  const email = mail("corte"); await page.goto("/reservar?actividad=nado-libre&plan=NL-1H"); await pickSwimDay(page, 7); await slots(page).and(page.getByRole("radio", { name: /Disponible|Últimos cupos/ })).first().click(); await go(page); await fillGuest(page, email); await acceptGear(page); await go(page);
  let cut = 0; await page.route(/\/reservar/, async (r) => { if (r.request().method() !== "POST" || cut++) return r.fallback(); await r.fetch(); await r.abort("connectionreset"); });
  const b = page.getByRole("button", { name: "Confirmar y pagar" }); await b.click(); await expect(page.getByText(/presiona el botón de nuevo: si ya había quedado guardada, no se duplicará/)).toBeVisible(); await expect(b).toBeEnabled();
  await b.click(); await page.waitForURL(/\/reserva\//); expect((await q("select count(*)::int n from bookings where contact_email=$1", [email]))[0].n).toBe(1); await q("delete from bookings where contact_email=$1", [email]);
});
