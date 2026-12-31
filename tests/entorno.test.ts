import { describe, expect, it } from "vitest";
import { missingEnv } from "../src/lib/required-env";
import { CUT, safely } from "../src/lib/safely";
const all = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", NEXT_PUBLIC_SITE_URL: "https://x.netlify.app", SUPABASE_SECRET_KEY: "clave" };
describe("claves del hosting", () => {
  it("con todas las claves se publica", () => expect(missingEnv(all)).toEqual([]));
  it("nombra la que falta o está vacía", () => { expect(missingEnv({ ...all, SUPABASE_SECRET_KEY: undefined })).toEqual(["Falta SUPABASE_SECRET_KEY."]); expect(missingEnv({ ...all, NEXT_PUBLIC_SITE_URL: " " })).toEqual(["Falta NEXT_PUBLIC_SITE_URL."]); });
  it("detecta la clave pública puesta en lugar de la secreta", () => expect(missingEnv({ ...all, SUPABASE_SECRET_KEY: all.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY })[0]).toContain("clave pública"));
});
describe("acciones que no responden", () => {
  it("una respuesta normal pasa igual", async () => expect(await safely(Promise.resolve({ ok: true as const, data: 1 }))).toEqual({ ok: true, data: 1 }));
  it("un corte se convierte en un aviso", async () => expect(await safely(Promise.reject(new TypeError("Failed to fetch")))).toEqual({ ok: false, error: CUT }));
  it("las redirecciones siguen su curso", async () => { const e = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/admin;307;" }); await expect(safely(Promise.reject(e))).rejects.toBe(e); });
});
