import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "e2e", timeout: 60_000, fullyParallel: true, workers: 3, reporter: [["list"]],
  use: { actionTimeout: 10_000, baseURL: "http://localhost:3000", locale: "es-CL", timezoneId: "America/Santiago" },
  projects: [{ name: "celular", use: { ...devices["Pixel 7"] }, testIgnore: /admin|temporada|promocion|seguridad/ }, { name: "escritorio", use: { viewport: { width: 1360, height: 850 } }, testIgnore: /temporada|promocion|seguridad/ },
    // Cambia la configuración global (temporada, precios, implementos, promoción): corre sola, al final.
    { name: "temporada", use: { viewport: { width: 1360, height: 850 } }, testMatch: /temporada|promocion/, fullyParallel: false, dependencies: ["celular", "escritorio"] },
    // Exige el segundo paso a todo el equipo mientras corre: nadie más puede estar usando el panel.
    { name: "seguridad", use: { viewport: { width: 1360, height: 850 } }, testMatch: /seguridad/, fullyParallel: false, dependencies: ["temporada"] }],
  webServer: { command: "npm run start", url: "http://localhost:3000", reuseExistingServer: true },
});
