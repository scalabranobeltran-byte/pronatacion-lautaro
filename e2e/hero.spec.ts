import { expect, test, type Page } from "@playwright/test";
const state = (page: Page) => page.locator("video").evaluate((v: HTMLVideoElement) => ({ paused: v.paused, t: v.currentTime, muted: v.muted, loop: v.loop, inline: v.playsInline, controls: v.controls, file: v.currentSrc.split("/").pop(), opacity: getComputedStyle(v).opacity }));
const playing = (page: Page) => expect.poll(async () => { const s = await state(page); return !s.paused && s.t > 0; }).toBe(true);
test("el video de la portada parte solo, sin sonido ni controles, y llena el fondo", async ({ page, isMobile }) => {
  await page.goto("/"); await playing(page); await expect(page.locator("video")).toHaveCSS("opacity", "1");
  expect(await state(page)).toMatchObject({ muted: true, loop: true, inline: true, controls: false, file: isMobile ? "pronatacion-movil.mp4" : "pronatacion.mp4" });
  const fit = await page.locator("video").evaluate((v) => { const a = v.getBoundingClientRect(), b = v.closest("section")!.getBoundingClientRect(); return [getComputedStyle(v).objectFit, a.width - b.width, a.height - b.height]; }); expect(fit).toEqual(["cover", 0, 0]);
  for (const n of ["Reservar nado libre", "Ver otras actividades"]) await expect(page.locator("main").getByRole("link", { name: n }).first()).toBeInViewport({ ratio: 1 });
});
test("el video se pausa al salir de pantalla, vuelve al regresar y respeta la pausa manual", async ({ page }) => {
  await page.goto("/"); await playing(page); const go = (y: number) => page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y), paused = () => state(page).then((s) => s.paused);
  await go(3000); await expect.poll(paused).toBe(true); await go(0); await playing(page);
  await page.getByRole("button", { name: "Pausar video de fondo" }).click(); await expect.poll(paused).toBe(true);
  await go(3000); await go(0); await page.waitForTimeout(300); expect(await paused()).toBe(true);
  await page.getByRole("button", { name: "Reproducir video de fondo" }).click(); await playing(page);
});
test("con movimiento reducido queda la fotografía y el video solo parte si la persona lo pide", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); const asked: string[] = []; page.on("request", (r) => { if (r.url().includes("/videos/")) asked.push(r.url()); });
  await page.goto("/", { waitUntil: "networkidle" }); await expect(page.locator("video")).toHaveCount(0); expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Reproducir video de fondo" }).click(); await playing(page);
});
test("si el video falla, la portada sigue con la fotografía", async ({ page }) => {
  await page.route("**/videos/**", (r) => r.abort()); await page.goto("/"); await expect(page.locator("video")).toHaveCount(0); await expect(page.getByRole("button", { name: /video de fondo/ })).toHaveCount(0);
  const img = page.getByAltText("Piscina semiolímpica techada de Pronatación en Lautaro"); await expect(img).toBeVisible(); expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
});
