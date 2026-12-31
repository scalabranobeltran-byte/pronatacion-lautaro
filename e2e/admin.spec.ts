import { chromium, expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import QRCode from "qrcode";
import { guestBooking, login, mail, pool, q, sendProof, shot } from "./util";
test("comprobante → aprobación → QR → cámara de recepción", async ({ page, browser }) => {
  const token = await guestBooking(page, mail("flujo")); await sendProof(page); const code = (await q("select code from bookings where public_token=$1", [token]))[0].code;
  const a = await (await browser.newContext({ locale: "es-CL" })).newPage(); await login(a, "admin", "/admin/pagos");
  const card = a.locator("div", { hasText: code }).filter({ has: a.getByRole("button", { name: "Revisar pago" }) }).last(); await card.getByRole("button", { name: "Revisar pago" }).click();
  await a.getByRole("dialog").getByRole("button", { name: "Ver comprobante" }).click(); const im = a.getByAltText("Comprobante"); await expect(im).toHaveAttribute("src", /\/storage\/v1\/object\/sign\/comprobantes\//); await expect.poll(() => im.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(64); await a.keyboard.press("Escape");
  await a.getByLabel("Monto recibido en la cuenta").fill("4000"); await a.getByLabel(/Referencia/).fill("OP" + Date.now()); await a.getByRole("button", { name: "Aprobar y confirmar reserva" }).click(); await expect(a.getByRole("dialog")).toContainText(/monto/i); await shot(a, "admin-revision");
  await a.getByLabel("Monto recibido en la cuenta").fill("5000"); await a.getByRole("button", { name: "Aprobar y confirmar reserva" }).click(); await expect(a.getByRole("dialog")).toHaveCount(0);
  await page.reload(); await expect(page.getByRole("heading", { name: "¡Nos vemos en el agua!" })).toBeVisible(); await expect(page.getByRole("img", { name: "Código QR de ingreso" })).toBeVisible(); await shot(page, "qr");
  // La reserva se traslada a una sesión propia que ocurre ahora (así otra prueba no la modifica) y un video con el QR hace de cámara.
  const [t] = await q("select t.token, bs.booking_id b, bs.session_id s from tickets t join bookings b on b.id=t.booking_id join booking_sessions bs on bs.booking_id=b.id where b.public_token=$1", [token]);
  const c = await pool.connect(); try {
    await c.query("begin"); await c.query("set local session_replication_role = replica");
    const id = (await c.query("insert into sessions(activity_id,date,start_time,end_time,starts_at,ends_at,is_manual) select activity_id, today_cl(), time '01:00' + (random()*9000)::int * interval '1 second', '05:59', now()-interval '5 min', now()+interval '40 min', true from sessions where id=$1 returning id", [t.s])).rows[0].id;
    await c.query("insert into session_lanes(session_id,lane_id,capacity,period,active) select $1, lane_id, 1, 'empty', false from booking_sessions where booking_id=$2", [id, t.b]); await c.query("update booking_sessions set session_id=$1 where booking_id=$2", [id, t.b]); await c.query("commit");
  } finally { c.release(); }
  const dir = mkdtempSync(path.join(tmpdir(), "qr-")), img = path.join(dir, "qr.png"), vid = path.join(dir, "qr.mjpeg"); writeFileSync(img, await QRCode.toBuffer(t.token, { width: 420, margin: 4 }));
  execFileSync("ffmpeg", ["-loglevel", "error", "-loop", "1", "-i", img, "-t", "1", "-r", "10", "-vf", "pad=640:480:(ow-iw)/2:(oh-ih)/2:white", "-pix_fmt", "yuvj420p", "-f", "mjpeg", vid]);
  const b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${vid}`] }); const r = await (await b.newContext({ baseURL: "http://localhost:3000", viewport: { width: 1200, height: 800 } })).newPage();
  await login(r, "recepcion", "/admin/asistencia"); await r.getByRole("button", { name: "Activar cámara" }).click(); await expect(r.getByText("Puede ingresar", { exact: true })).toBeVisible({ timeout: 20_000 }); await expect(r.getByText("Persona Prueba")).toBeVisible(); await shot(r, "escaner-ok");
  await expect(r.getByText("Este ingreso ya fue utilizado")).toBeVisible({ timeout: 20_000 }); await r.getByRole("tab", { name: "Lista de asistencia" }).click(); await b.close();
  expect((await q("select count(*)::int n from attendance a join tickets k on k.id=a.ticket_id join bookings bk on bk.id=k.booking_id where bk.public_token=$1", [token]))[0].n).toBe(1);
});
test("rechazar un pago avisa al cliente y libera el cupo", async ({ page, browser }) => {
  const token = await guestBooking(page, mail("rechazo")); await sendProof(page); const code = (await q("select code from bookings where public_token=$1", [token]))[0].code;
  const a = await (await browser.newContext({ locale: "es-CL" })).newPage(); await login(a, "admin", "/admin/pagos"); await a.locator("div", { hasText: code }).filter({ has: a.getByRole("button", { name: "Revisar pago" }) }).last().getByRole("button", { name: "Revisar pago" }).click();
  await a.getByRole("dialog").getByRole("button", { name: "Rechazar", exact: true }).click(); await a.getByLabel("Motivo del rechazo").fill("El monto no aparece en la cuenta"); await a.getByRole("button", { name: "Rechazar pago" }).click(); await expect(a.getByRole("dialog")).toHaveCount(0);
  await page.reload(); await expect(page.getByText("El monto no aparece en la cuenta")).toBeVisible();
});
test("cada rol ve solo lo que le corresponde", async ({ page, browser }) => {
  await login(page, "recepcion", "/admin/reservas"); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); await page.goto("/admin/configuracion"); await expect(page).toHaveURL(/sin-permiso/);
  const p = await (await browser.newContext()).newPage(); await login(p, "profesor", "/admin/pagos"); await expect(p).toHaveURL(/sin-permiso/); await p.goto("/admin/asistencia"); await expect(p.getByRole("heading", { level: 1 })).toHaveText("Asistencia y QR");
});
test("cambiar un precio en el panel actualiza el sitio público", async ({ page }) => {
  await login(page, "admin", "/admin/configuracion"); await page.getByRole("tab", { name: "Planes y precios" }).click(); const row = page.getByRole("row", { name: /Clase individual/ }).first(); await row.getByRole("button", { name: /editar/i }).click();
  const f = page.getByRole("dialog"); await shot(page, "editar-plan"); await f.getByLabel(/^Precio/).fill("5500"); await f.getByRole("button", { name: /guardar/i }).click(); await expect(f).toHaveCount(0);
  await page.goto("/planes"); await expect(page.getByText("$5.500")).toBeVisible(); await q("update plans set price=5000 where price=5500");
});

const tomorrow = (n = 1) => new Date(Date.now() + n * 864e5 - 3 * 36e5).toISOString().slice(0, 10);
test("reserva manual en efectivo desde el panel", async ({ page }) => {
  const e = mail("manual"); await login(page, "admin", "/admin/reservas"); await page.getByRole("button", { name: "Reserva manual" }).click(); const d = page.getByRole("dialog");
  await d.getByLabel("Fecha o inicio").fill(tomorrow(6)); await d.getByRole("radio").filter({ hasText: /cupos/ }).first().click(); await d.getByLabel("Nombre del cliente").fill("Persona Mostrador"); await d.getByLabel("Teléfono").fill(`+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}`); await d.getByLabel("Correo").fill(e); await expect(d.getByText("$5.000", { exact: true })).toBeVisible(); await shot(page, "manual"); await d.getByRole("button", { name: "Crear reserva" }).click(); await expect(d).toHaveCount(0);
  expect((await q("select b.status::text, p.status::text pay, p.method::text from bookings b join payments p on p.booking_id=b.id where contact_email=$1", [e]))[0]).toEqual({ status: "confirmada", pay: "aprobado", method: "efectivo" });
});
test("aprobar un arriendo bloquea los carriles y evita cruces", async ({ page }) => {
  await q("delete from bookings where contact_email like 'arriendo-%@prueba.test'"); await q("delete from sessions where rental_id is not null and start_time='20:30'");
  const e = mail("arriendo"), name = "Club " + e.split("@")[0]; await q("insert into rental_requests (contact_name, contact_email, contact_phone, organization_name, group_type, lanes_count, people, weekly_frequency, weekdays, start_time, start_date) values ('Entrenador Prueba',$1,'+56 9 1234 5678',$2,'Club',1,8,1,'{1,2,3,4,5,6,7}','20:30',$3)", [e, name, tomorrow(3)]);
  await login(page, "admin", "/admin/reservas"); await page.getByRole("tab", { name: /Solicitudes de arriendo/ }).click(); await page.locator("div.p-5", { hasText: name }).getByRole("button", { name: "Revisar solicitud" }).click(); const d = page.getByRole("dialog");
  await d.getByRole("button", { name: "5", exact: true }).click(); await d.getByLabel("Reservar hasta").fill(tomorrow(4)); await d.getByLabel("Total a cobrar (CLP)").fill("35000"); await shot(page, "arriendo"); await d.getByRole("button", { name: "Aprobar arriendo" }).click(); await expect(d).toHaveCount(0);
  const [b] = await q("select b.id, b.status::text, b.total from bookings b where contact_email=$1", [e]); expect(b).toMatchObject({ status: "pendiente_pago", total: 35000 });
  const [s] = await q("select sl.session_id from session_lanes sl join sessions s on s.id=sl.session_id where s.rental_id is not null and sl.lane_id=5 and s.date=$1 limit 1", [tomorrow(3)]); expect(s).toBeTruthy();
  await page.goto(`/admin/carriles?fecha=${tomorrow(3)}&hora=20:30`); await expect(page.getByText(/Arriendo/).first()).toBeVisible(); await shot(page, "carriles-arriendo");
  await q("delete from bookings where id=$1", [b.id]); await q("delete from sessions where rental_id is not null and start_time='20:30'");
});
test("convenio: el trabajador validado ve su tarifa y paga por planilla autorizada", async ({ page, browser }) => {
  await q("delete from bookings where contact_email='trabajador@demo.test'"); await login(page, "trabajador", "/planes"); await expect(page.getByText("$56.000")).toBeVisible(); await page.goto("/reservar?actividad=cursos-convenio"); await page.getByRole("button", { name: /1 clase/ }).first().click(); await page.locator('button[aria-pressed][aria-label*=", Disponible"]:not([disabled])').first().click(); await page.getByRole("radio").first().click();
  const go = (n: string) => page.getByRole("button", { name: n }).filter({ visible: true }).last().click(); await go("Continuar"); await go("Revisar resumen"); await page.getByRole("radio", { name: /Descuento por planilla/ }).click(); await page.getByRole("checkbox", { name: /Declaro conocer/ }).check(); await go("Solicitar por planilla"); await expect(page.getByText("Esperando a tu convenio")).toBeVisible(); const token = page.url().split("/").pop();
  const m = await (await browser.newContext()).newPage(); await login(m, "convenio", "/mi-cuenta/organizacion"); await m.getByRole("tab", { name: /Autorizar planilla/ }).click(); await m.getByRole("button", { name: "Autorizar descuento" }).first().click(); await expect.poll(async () => (await q("select status::text from bookings where public_token=$1", [token]))[0].status).toBe("confirmada");
  await m.getByRole("tab", { name: "Reporte mensual" }).click(); await m.getByLabel("Mes", { exact: true }).fill((await q("select to_char(period_start, 'YYYY-MM') mes from bookings where public_token=$1", [token]))[0].mes); await expect(m.getByText("Tomás Demo").first()).toBeVisible(); // a fin de mes la clase cae en el siguiente await shot(m, "convenio-reporte"); const [dl] = await Promise.all([m.waitForEvent("download"), m.getByRole("button", { name: "Exportar Excel" }).click()]); expect(dl.suggestedFilename()).toMatch(/\.xlsx$/);
  await page.goto("/mi-cuenta"); await shot(page, "trabajador"); await q("delete from bookings where public_token=$1", [token]);
});
test("editar carriles y cerrar un día se refleja en la disponibilidad", async ({ page }) => {
  const day = tomorrow(25); await login(page, "admin", "/admin/calendario"); await page.getByRole("tab", { name: "Horarios" }).click(); await shot(page, "horarios"); await page.getByRole("tab", { name: "Cursos" }).click(); await shot(page, "cursos");
  await page.getByRole("tab", { name: "Feriados y cierres" }).click(); await page.getByLabel("Fecha").fill(day); await page.getByLabel("Motivo").fill("Mantención de prueba"); await page.getByRole("button", { name: "Guardar fecha" }).click(); await expect(page.getByText("Mantención de prueba")).toBeVisible(); await shot(page, "cierres");
  const open = async () => (await q("select count(*)::int n from sessions where date=$1 and status='programada'", [day]))[0].n; expect(await open()).toBe(0);
  await page.locator("div", { hasText: "Mantención de prueba" }).getByRole("button", { name: "Eliminar" }).last().click(); await expect(page.getByText("Mantención de prueba")).toHaveCount(0); expect(await open()).toBeGreaterThan(0);
  await page.goto(`/admin/carriles?fecha=${day}`); await page.getByRole("button", { name: /^Carril 6/ }).first().click(); await shot(page, "editar-carril"); await expect(page.getByRole("dialog")).toBeVisible();
});
test("la tarea programada exige su clave", async ({ request }) => { expect((await request.get("/api/cron")).status()).toBe(401); expect((await request.get("/api/cron", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })).status()).toBe(200); });
