import { expect, test, type Page } from "@playwright/test";
import { acceptGear, anon, fillGuest, go, mail, pickSwimDay, q, sendProof, service, shot, slots } from "./util";

const URL = "/reservar?actividad=nado-libre", free = (page: Page) => slots(page).and(page.getByRole("radio", { name: /Disponible|Últimos cupos/ }));
const total = (page: Page) => page.locator("[data-total]"), cl = (n: number) => q("select (today_cl() + $1::int)::text d", [n]).then((r) => r[0].d as string);
const add = async (page: Page, n: number) => { for (let i = 0; i < n; i++) await page.getByRole("button", { name: "Agregar persona" }).click(); };
/** Sesión propia, fuera de la agenda, para controlar sus cupos sin afectar a las demás pruebas. */
async function session(day: number, start: string, end: string, capacity: number, lane: number) {
  const [s] = await q("insert into sessions(activity_id,date,start_time,end_time,starts_at,ends_at,is_manual) select id, today_cl() + $1::int, $2, $3, now(), now(), true from activities where slug='nado-libre' returning id, date::text", [day, start, end]);
  await q("insert into session_lanes(session_id,lane_id,capacity,period) values($1,$2,$3,'empty')", [s.id, lane, capacity]); return s as { id: string; date: string };
}
/** Otra persona reserva en paralelo, por la misma función que usa el sitio. */
async function other(s: { date: string }, time: string, people = 1) { const [p] = await q("select id from plans where code='NL-1H'"), { error } = await anon().rpc("create_booking", { p: { plan_id: p.id, date: s.date, time, people, name: "Otra Persona", email: mail("otra"), phone: `+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}`, gear_accepted: true } }); if (error) throw error; }
const drop = async (ids: string[]) => { await q("delete from bookings where id in (select booking_id from booking_sessions where session_id = any($1))", [ids]); await q("delete from sessions where id = any($1)", [ids]); };

test("de la portada al pago y la confirmación en menos de un minuto", async ({ page, isMobile }, info) => {
  const t0 = Date.now(), p = info.project.name; await page.goto("/"); await page.locator("main").getByRole("link", { name: "Reservar nado libre" }).click(); await page.waitForURL(/actividad=nado-libre/);
  await expect(page.getByRole("heading", { name: "Reserva tu nado libre", level: 1 })).toBeVisible(); await expect(page.getByText("Elige tu horario y disfruta del agua a tu ritmo.")).toBeVisible();
  const [a, b] = await Promise.all([page.getByRole("radio", { name: /^1 hora/i }).boundingBox(), page.getByRole("radio", { name: /^2 horas/i }).boundingBox()]); expect(a!.y).toBe(b!.y); expect(b!.x).toBeGreaterThan(a!.x + a!.width);
  await expect(page.getByRole("radio", { name: /^2 horas/i })).toContainText(/\$8\.000.*\$4\.000 por hora.*Mejor precio.*Ahorra 20%/i);
  await add(page, 1); await expect(total(page)).toHaveText("$10.000"); await page.getByRole("radio", { name: /^2 horas/i }).click(); await expect(total(page)).toHaveText("$16.000"); await expect(page.locator("[data-barra]")).toContainText("2 personas · 2 horas");
  // La barra no convive con el botón de WhatsApp ni con el menú inferior.
  await expect(page.locator("[data-fab]")).toBeHidden(); if (isMobile) await expect(page.getByRole("navigation", { name: /inferior|rápid/i })).toHaveCount(0);
  await pickSwimDay(page, 5); await free(page).nth(1).click(); await expect(page.getByText(/Son dos bloques seguidos/)).toBeVisible(); await shot(page, `${p}-nl-1`); await go(page);
  await go(page); await expect(page.getByText(/correo/i).first()).toBeVisible(); await expect(page.getByText("Marca esta casilla para continuar con tu reserva.")).toBeVisible(); // valida antes de avanzar
  const e = mail("web"); await fillGuest(page, e); await go(page); await expect(page.getByRole("heading", { name: "Tus datos" })).toBeVisible(); await acceptGear(page); await go(page);
  const sum = page.locator("dl").first(); for (const t of ["Fecha", "Hora de entrada", "Hora de salida", "Duración", "2 horas", "Personas"]) await expect(sum).toContainText(t); await expect(page.getByText("Subtotal (2 × $8.000)")).toBeVisible(); await shot(page, `${p}-nl-3`);
  await expect(page.locator("[data-barra]").getByRole("button")).toBeEnabled(); await go(page); await page.waitForURL(/\/reserva\//);
  await expect(page.getByRole("timer")).toContainText(/1[45]:\d\d/); await expect(page.getByRole("heading", { name: "1. Transfiere $16.000" })).toBeVisible(); await page.getByRole("button", { name: "Copiar todos los datos" }).click(); await expect(page.getByText("Datos copiados")).toBeVisible();
  await expect(page.getByRole("button", { name: /Tomar foto/ })).toBeVisible({ visible: isMobile }); await expect(page.getByLabel("Foto del comprobante")).toHaveAttribute("capture", "environment");
  await sendProof(page); expect(Date.now() - t0).toBeLessThan(60_000);
  const token = page.url().split("/").pop()!, [r] = await q("select b.id, code, status::text, people, total, (select count(*)::int from booking_sessions where booking_id=b.id) n from bookings b where public_token=$1", [token]); expect(r).toMatchObject({ status: "pendiente_validacion", people: 2, total: 16000, n: 2 }); // adjuntar no aprueba
  await expect(page.getByText(r.code).first()).toBeVisible(); await expect(page.getByText("En revisión")).toBeVisible(); await expect(page.getByText("2 personas")).toBeVisible(); await expect(page.getByRole("img", { name: /Código QR/ })).toHaveCount(0); for (const g of ["Gorro de natación", "Lentes de natación", "Hawaianas o sandalias"]) await expect(page.getByText(g).first()).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Cómo llegar" })).toHaveAttribute("href", /google\.com\/maps/); await expect(page.getByRole("link", { name: "Consultar por WhatsApp" })).toHaveAttribute("href", new RegExp(`wa\\.me/56987830972.*${r.code}`));
  await page.getByRole("button", { name: "Agregar al calendario" }).click(); await expect(page.getByRole("link", { name: /Google Calendar/ })).toHaveAttribute("href", /calendar\.google\.com.*dates=\d{8}T\d{6}Z(%2F|\/)\d{8}T\d{6}Z/);
  const ics = await page.request.get(`/reserva/${token}/calendario.ics`), txt = await ics.text(); expect(ics.headers()["content-type"]).toContain("text/calendar"); expect(txt.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  const [w] = await q("select to_char(min(starts_at) at time zone 'UTC','YYYYMMDD\"T\"HH24MISS\"Z\"') a, to_char(max(ends_at) at time zone 'UTC','YYYYMMDD\"T\"HH24MISS\"Z\"') z from booking_sessions bs join sessions s on s.id=bs.session_id where booking_id=$1", [r.id]); expect(txt).toContain(`DTSTART:${w.a}`); expect(txt).toContain(`DTEND:${w.z}`);
  await page.keyboard.press("Escape"); await shot(page, `${p}-nl-5`);
});

test("pagan 4 y la quinta entra gratis: aviso, cálculo y cupo de la persona gratis", async ({ page }) => {
  await page.goto(URL); await expect(free(page).first()).toBeVisible(); await add(page, 3); await expect(page.getByText("¡Invita a una persona más sin costo adicional!")).toBeVisible(); await expect(total(page)).toHaveText("$20.000");
  await page.getByRole("button", { name: "Agregar", exact: true }).click(); await expect(page.getByText("¡Excelente! Tienes una entrada gratis.")).toBeVisible(); const box = page.getByRole("status").filter({ hasText: "¡Excelente!" }); for (const t of ["$25.000", "−$5.000", "$20.000"]) await expect(box).toContainText(t); await expect(total(page)).toHaveText("$20.000");
  await page.getByRole("button", { name: "Quitar persona" }).click(); await expect(page.getByText("¡Excelente! Tienes una entrada gratis.")).toHaveCount(0);
  await add(page, 1); await pickSwimDay(page, 9); await free(page).first().click(); await go(page); await fillGuest(page, mail("quinta")); await acceptGear(page); await go(page); await expect(page.getByText("Pagan 4 y la quinta persona entra gratis")).toBeVisible(); await go(page); await page.waitForURL(/\/reserva\//);
  const [r] = await q("select people, subtotal, discount, total, (select sum(people)::int from booking_sessions where booking_id=b.id) seats from bookings b where public_token=$1", [page.url().split("/").pop()]); expect(r).toEqual({ people: 5, subtotal: 25000, discount: 5000, total: 20000, seats: 5 });
});

test("horarios completos, sin cupos para el grupo, ya iniciados y perdidos a último momento", async ({ page, isMobile }) => {
  const lane = isMobile ? 5 : 6, ids: string[] = []; try {
    const D = isMobile ? 17 : 18, full = await session(D, "05:00", "05:30", 1, lane), few = await session(D, "05:40", "06:10", 2, lane), past = await session(0, isMobile ? "00:00" : "00:01", "00:05", 9, lane); ids.push(full.id, few.id, past.id);
    await other(full, "05:00"); await page.goto(`${URL}&fecha=${full.date}`);
    const s = (t: string) => slots(page).and(page.getByRole("radio", { name: new RegExp(`^${t} a`) })); await expect(s("05:40")).toHaveAccessibleName("05:40 a 06:10, 2 cupos, Últimos cupos");
    await expect(s("05:00")).toHaveAccessibleName(/Completo/); await expect(s("05:00")).toBeDisabled(); await page.getByRole("button", { name: "Avisarme si se libera un cupo a las 05:00" }).click(); await expect(page.getByRole("dialog", { name: "Lista de espera" })).toBeVisible(); await page.keyboard.press("Escape");
    await s("05:40").click(); await add(page, 2); await expect(page.getByText("A las 05:40 quedan 2 cupos. Elige otro horario para 3 personas.")).toBeVisible(); await expect(s("05:40")).toBeDisabled(); await expect(s("05:40")).toHaveAccessibleName(/No alcanzan/);
    await page.getByRole("button", { name: "Quitar persona" }).click(); await s("05:40").click(); await go(page); await fillGuest(page, mail("perdido")); await acceptGear(page); await go(page); await expect(page.getByRole("heading", { name: "Revisa tu reserva" })).toBeVisible(); await expect(page.locator("[data-barra]").getByRole("button")).toBeEnabled();
    await other(few, "05:40"); // toma un cupo justo antes de confirmar
    const c = page.locator("[data-barra]").getByRole("button", { name: "Confirmar y pagar" }); if (await c.isVisible()) await c.click({ timeout: 2000 }).catch(() => {}); await expect(page.getByRole("heading", { name: "¿A qué hora?" })).toBeInViewport(); await expect(page.locator("#horario").getByText(/cupo/i).first()).toBeVisible();
    expect((await q("select sum(people)::int n from booking_sessions where session_id=$1", [few.id]))[0].n).toBe(1); // sin sobreventa
    await free(page).last().click(); await go(page); await expect(page.getByLabel("Nombre completo")).toHaveValue("Persona Prueba"); // conserva lo escrito
    await page.goto(`${URL}&fecha=${await cl(0)}`); await expect(page.locator(`[data-dia="${await cl(0)}"]`)).toBeVisible(); await expect(slots(page).first()).toBeVisible(); await expect(s("00:0\\d")).toHaveCount(0);
  } finally { await drop(ids); }
});

test("cambiar una selección desde el resumen no pierde los datos", async ({ page }) => {
  await page.goto(URL); await pickSwimDay(page, 7); await free(page).nth(2).click(); await go(page); await fillGuest(page, "resumen@prueba.test"); await acceptGear(page); await go(page); await expect(total(page)).toHaveText("$5.000");
  await page.getByRole("button", { name: "Cambiar personas" }).click(); await add(page, 1); await expect(total(page)).toHaveText("$10.000"); await go(page); await expect(page.getByLabel("Correo electrónico")).toHaveValue("resumen@prueba.test"); await expect(page.getByRole("checkbox", { name: /Declaro conocer/ })).toBeChecked(); await go(page); await expect(page.getByText("Subtotal (2 × $5.000)")).toBeVisible();
  await page.getByRole("button", { name: "Cambiar duración" }).click(); await page.getByRole("radio", { name: /^2 horas/i }).click(); await expect(total(page)).toHaveText("$16.000");
});

test("fechas: accesos rápidos, otra fecha y límites del periodo", async ({ page }) => {
  await page.goto(URL); await expect(free(page).first()).toBeVisible(); await expect(page.locator("[data-dia]")).toHaveCount(31); await expect(page.locator("[data-dia]").first()).toHaveAttribute("data-dia", await cl(0)); await expect(page.locator("[data-dia]").last()).toHaveAttribute("data-dia", await cl(30));
  await page.getByRole("button", { name: "Mañana", exact: true }).click(); await expect(page.locator(`[data-dia="${await cl(1)}"]`)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Seleccionar otra fecha" }).click(); const d = page.getByRole("dialog"); await d.locator('button[aria-label*=", Disponible"]').last().click(); await expect(d).toHaveCount(0); await expect(page.locator('[data-dia][aria-pressed="true"]')).toBeInViewport();
});

test("con un plan vigente se usa una sesión sin volver a pagar", async ({ page }) => {
  const sb = service(), e = mail("plan"); const { data, error } = await sb.auth.admin.createUser({ email: e, password: "Demo-2027!", email_confirm: true, user_metadata: { full_name: "Nadadora Plan", phone: `+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}` } }); if (error) throw error;
  try {
    const [b] = await q("insert into bookings(code,user_id,activity_id,plan_id,contact_name,contact_email,contact_phone,participant_name,people,status,subtotal,total,period_start,period_end,start_time) select new_booking_code(),$1,p.activity_id,p.id,'Nadadora Plan',$2,'+56 9 1234 5678','Nadadora Plan',1,'pendiente_validacion',p.price,p.price,today_cl(),today_cl()+27,'16:00' from plans p where code='NL-PRO' returning id, public_token, activity_id", [data.user.id, e]);
    const ss = await q("select id, date::text from sessions where activity_id=$1 and date > today_cl()+3 and date < today_cl()+27 and status='programada' and start_time between '15:00' and '18:00' and session_remaining(id) > 0 order by date, start_time", [b.activity_id]), days = [...new Map(ss.map((s: any) => [s.date, s])).values()].slice(0, 2) as any[];
    for (const s of days) await q("select allocate($1,$2,1)", [b.id, s.id]); await q("select confirm_booking_internal($1)", [b.id]); const before = (await q("select count(*)::int n from payments"))[0].n;
    await page.goto(`/ingresar?volver=${encodeURIComponent(URL)}`); await page.getByLabel("Correo electrónico").fill(e); await page.getByLabel("Contraseña").fill("Demo-2027!"); await page.getByRole("button", { name: "Ingresar" }).click(); await page.waitForURL(/actividad=nado-libre/);
    await page.getByRole("button", { name: /Usar mi plan/ }).click(); await expect(page.getByText("2 sesiones disponibles")).toBeVisible(); await expect(total(page)).toHaveText("$0"); await expect(page.getByRole("button", { name: "Agregar persona" })).toHaveCount(0);
    await page.locator(`[data-dia="${days[0].date}"]`).click(); await free(page).first().click(); await go(page); await acceptGear(page); await go(page); await expect(page.getByText("Incluida en tu plan")).toBeVisible(); await page.getByRole("button", { name: "Reservar con mi plan" }).click();
    await page.waitForURL(new RegExp(`/reserva/${b.public_token}`)); await expect(page.getByText("Tu sesión quedó reservada:")).toBeVisible(); const after = await q("select bs.session_id from booking_sessions bs where booking_id=$1", [b.id]); expect(after).toHaveLength(2); expect(after.map((x: any) => x.session_id)).not.toContain(days[0].id); expect((await q("select count(*)::int n from payments where booking_id=$1", [b.id]))[0].n).toBe(0); expect(before).toBeGreaterThanOrEqual(0);
  } finally { await q("delete from bookings where contact_email=$1", [e]); await sb.auth.admin.deleteUser(data.user.id); }
});

test("la tarjeta destacada muestra solo cupos reales de hoy y abre la reserva", async ({ page }) => {
  for (const u of ["/", "/actividades"]) {
    await page.goto(u); const c = page.getByRole("article", { name: "Nado libre" }); await expect(c).toHaveCount(1); await expect(c).toContainText("Desde $5.000"); await expect(c).toContainText("1 o 2 horas"); await expect(c.getByRole("img", { name: /piscina/i })).toBeVisible(); await expect(c.getByRole("link", { name: "Reservar ahora" })).toHaveAttribute("href", /actividad=nado-libre$/);
    const n = (await q("select count(*)::int n from swim_availability(today_cl(), today_cl()) where state in ('disponible','ultimos')"))[0].n; if (n) await expect(c).toContainText(n === 1 ? "1 horario" : `${n} horarios`); else await expect(c).not.toContainText("Hoy");
  }
});

test("los tres pasos se ajustan entre 320 y 1440 px y la barra no tapa el último contenido", async ({ page, isMobile }) => {
  test.skip(isMobile, "Se prueba cambiando el ancho");
  const fit = async (step: string) => { for (const w of [320, 360, 390, 768, 1024, 1280, 1440]) { await page.setViewportSize({ width: w, height: 800 }); expect(await page.evaluate(() => document.documentElement.scrollWidth), `${step} a ${w}px`).toBeLessThanOrEqual(w); await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); const [f, b] = [await page.locator("footer p").last().boundingBox(), await page.locator("[data-barra]").boundingBox()]; expect(f!.y + f!.height, `${step}: pie a ${w}px`).toBeLessThanOrEqual(b!.y); } };
  await page.goto("/actividades"); for (const w of [320, 768, 1024]) { await page.setViewportSize({ width: w, height: 800 }); expect(await page.evaluate(() => document.documentElement.scrollWidth), `actividades a ${w}px`).toBeLessThanOrEqual(w); }
  await page.goto(URL); await expect(free(page).first()).toBeVisible(); await add(page, 4); await page.getByRole("radio", { name: /^2 horas/i }).click(); await fit("paso 1"); await pickSwimDay(page, 4); await free(page).first().click(); await go(page); await fillGuest(page, mail("anchos")); await acceptGear(page); await fit("paso 2"); await go(page); await expect(page.getByRole("heading", { name: "Revisa tu reserva" })).toBeVisible(); await fit("paso 3");
});
