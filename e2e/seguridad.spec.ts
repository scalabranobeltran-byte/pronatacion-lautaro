import { expect, test } from "@playwright/test";
import { q, service } from "../tests/helpers";
import { totp } from "../tests/totp";
import { fillGuest, login, mail } from "./util";
/** Red de prueba (rango reservado para documentación): así el límite de intentos no afecta a los demás recorridos. */
const net = () => ({ "x-nf-client-connection-ip": `203.0.113.${1 + Math.floor(Math.random() * 250)}` });

test("adivinar una contraseña se bloquea al noveno intento, incluso con la correcta", async ({ browser }) => {
  const e = mail("fuerza"), sb = service(), { data } = await sb.auth.admin.createUser({ email: e, password: "Demo-2027!", email_confirm: true });
  const ctx = await browser.newContext({ extraHTTPHeaders: net() }), page = await ctx.newPage(); await page.goto("/ingresar"); const go = async (p: string) => { await page.getByLabel("Contraseña").fill(p); await page.getByRole("button", { name: "Ingresar" }).click(); };
  try {
    await page.getByLabel("Correo electrónico").fill(e);
    for (let i = 0; i < 8; i++) { const done = page.waitForResponse((r) => r.request().method() === "POST"); await go("clave-mala-" + i); await done; await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible(); }
    await go("Demo-2027!"); await expect(page.getByText("Demasiados intentos.")).toBeVisible(); await expect(page).toHaveURL(/ingresar/);
    // Otra persona, en otra red, entra sin problema.
    const other = await browser.newContext({ extraHTTPHeaders: { "x-nf-client-connection-ip": "198.51.100.7" } }), p2 = await other.newPage(); await p2.goto("/ingresar"); await p2.getByLabel("Correo electrónico").fill(e); await p2.getByLabel("Contraseña").fill("Demo-2027!"); await p2.getByRole("button", { name: "Ingresar" }).click(); await expect(p2).toHaveURL(/mi-cuenta/); await other.close();
  } finally { await ctx.close(); await sb.auth.admin.deleteUser(data.user!.id); }
});

test("gift card: la válida descuenta y adivinar códigos se bloquea", async ({ browser }) => {
  const [g] = await q("select code from gift_cards where active and balance > 0 limit 1"), ctx = await browser.newContext({ extraHTTPHeaders: net(), viewport: { width: 1360, height: 850 } }), page = await ctx.newPage();
  await page.goto("/reservar?actividad=nado-libre"); const next = () => page.locator("[data-barra]").getByRole("button").click(); await page.getByRole("radio").filter({ hasText: /cupos/ }).first().click(); await next(); await fillGuest(page, mail("gift")); const gear = page.getByRole("checkbox"); if (await gear.count()) await gear.first().check(); await next();
  await page.getByText("Tengo un cupón o una gift card").click(); const box = page.getByLabel("Gift card"), total = page.locator("[data-total]").first(), apply = () => page.getByRole("button", { name: "Aplicar" }).last().click(), clear = () => page.getByRole("button", { name: "Quitar código" }).click();
  await box.fill(g.code); await apply(); await expect(page.getByText("Gift card", { exact: true }).last()).toBeVisible(); await expect(page.locator("dl").filter({ hasText: "Gift card" }).last()).toContainText("−$"); await clear(); await expect(total.or(page.locator("[data-barra]")).first()).toBeVisible();
  for (let i = 0; i < 10; i++) { await box.fill("FALSA-" + i); await apply(); await expect(page.getByText("La gift card no es válida o no tiene saldo.").first()).toBeVisible(); await clear(); }
  await box.fill(g.code); await apply(); await expect(page.getByText("Demasiados intentos.").first()).toBeVisible(); await ctx.close(); // ni la correcta: el atacante no sabe si acertó
});

test("equipo: activa el segundo paso, entra con el código y el superadministrador lo puede reiniciar", async ({ browser }) => {
  const sb = service(), make = async (role: string) => { const e = mail(role), { data } = await sb.auth.admin.createUser({ email: e, password: "Demo-2027!", email_confirm: true, user_metadata: { full_name: "Equipo " + role } }); await q("update profiles set role=$2::app_role where id=$1", [data.user!.id, role]); return { e, id: data.user!.id }; };
  const boss = await make("superadmin"), desk = await make("recepcion"); await q("update settings set value='true' where key='staff_mfa'");
  const enter = async (e: string) => { const ctx = await browser.newContext({ viewport: { width: 1360, height: 850 } }), page = await ctx.newPage(); await page.goto("/ingresar"); await page.getByLabel("Correo electrónico").fill(e); await page.getByLabel("Contraseña").fill("Demo-2027!"); await page.getByRole("button", { name: "Ingresar" }).click(); await expect(page).toHaveURL(/verificacion/); return page; };
  const activate = async (page: Awaited<ReturnType<typeof enter>>) => { await page.getByRole("button", { name: "Mostrar el código para escanear" }).click(); const img = page.getByAltText("Código para escanear con la aplicación del teléfono"); await expect(img).toBeVisible(); expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0); return (await page.locator("p.font-mono").innerText()).trim(); };
  try {
    const p = await enter(desk.e); await p.goto("/admin/pagos"); await expect(p).toHaveURL(/verificacion/); // no hay atajo por la dirección
    const secret = await activate(p); await p.getByLabel("Código de 6 números").fill(totp(secret) === "111111" ? "222222" : "111111"); await p.getByRole("button", { name: "Entrar al panel" }).click(); await expect(p.getByText("El código no es correcto")).toBeVisible();
    await p.getByLabel("Código de 6 números").fill(totp(secret)); await p.getByRole("button", { name: "Entrar al panel" }).click(); await expect(p).toHaveURL(/\/admin/); await p.goto("/admin/pagos"); await expect(p.getByRole("heading", { name: "Pagos", exact: true }).first()).toBeVisible(); await p.context().close();
    const again = await enter(desk.e); await expect(again.getByRole("button", { name: "Mostrar el código" })).toHaveCount(0); await again.context().close(); // ya no se puede registrar otro teléfono con la contraseña
    const b = await enter(boss.e), s2 = await activate(b); await b.getByLabel("Código de 6 números").fill(totp(s2)); await b.getByRole("button", { name: "Entrar al panel" }).click(); await expect(b).toHaveURL(/\/admin/);
    await b.goto("/admin/clientes"); await b.getByRole("searchbox").or(b.getByPlaceholder(/Buscar/)).first().fill(desk.e); const row = b.getByRole("row").filter({ hasText: desk.e }); await expect(row).toContainText("Activo"); await row.getByRole("button", { name: "Cambiar rol" }).click(); await b.getByRole("button", { name: "Reiniciar verificación" }).click(); await expect(row).toContainText("Pendiente");
    const back = await enter(desk.e); await expect(back.getByRole("button", { name: "Mostrar el código" })).toBeVisible(); await back.context().close();
    await b.goto("/admin/configuracion"); await b.getByRole("tab", { name: "Roles y permisos" }).or(b.getByRole("button", { name: "Roles y permisos" })).first().click(); await expect(b.getByRole("checkbox", { name: /verificación en dos pasos/ })).toBeChecked(); await b.context().close();
  } finally { await q("update settings set value='false' where key='staff_mfa'"); for (const u of [boss, desk]) await sb.auth.admin.deleteUser(u.id); }
});

test("modo demostración: avisa en todo el sitio, lo oculta de Google y su interruptor está en el panel", async ({ page }) => {
  const bar = page.getByText("Modelo de demostración: las reservas y los pagos no son reales."), robots = page.locator('meta[name="robots"]');
  try {
    await page.goto("/"); await expect(bar).toHaveCount(0); expect(await robots.count() ? await robots.first().getAttribute("content") : "").not.toContain("noindex");
    await q("update settings set value='true' where key='demo_mode'"); for (const u of ["/", "/planes", "/reservar?actividad=nado-libre", "/ingresar"]) { await page.goto(u); await expect(bar, u).toBeVisible(); await expect(robots.first(), u).toHaveAttribute("content", /noindex/); }
    await login(page, "admin", "/admin/configuracion"); const toggle = page.getByLabel("Modo demostración"); await expect(toggle).toBeVisible();
  } finally { await q("update settings set value='false' where key='demo_mode'"); }
});
