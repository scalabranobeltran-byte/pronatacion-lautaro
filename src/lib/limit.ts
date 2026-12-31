import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { createAdmin } from "@/lib/supabase/admin";

/** Dirección de red de la visita, solo desde el encabezado que escribe el hosting (el visitante no puede falsificarlo). */
async function visitor(): Promise<string | null> {
  const h = await headers(), ip = (process.env.VERCEL ? h.get("x-real-ip") : (h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0]))?.trim().replace(/^::ffff:/, "");
  if (!ip || ip === "::1" || ip.startsWith("127.")) return null; // en el computador de desarrollo no se limita
  return ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip; // en IPv6 cada persona recibe una red completa (/64)
}
/** Intentos permitidos y en cuántos segundos. Holgado, porque varias personas pueden compartir una misma red móvil. */
const RULES = { reserva: [15, 3600], codigo: [10, 900], acceso: [8, 900], accesoRed: [40, 900], cuenta: [10, 3600], formulario: [8, 3600], comprobante: [20, 3600], segundoPaso: [8, 900] } as const;
type Rule = keyof typeof RULES;
/** `who` reemplaza a la dirección de red; `extra` la acompaña. */
type Key = { who?: string; extra?: string };
export const WAIT = "Demasiados intentos. Espera unos minutos y vuelve a probar.";

/** Se guarda una huella irreversible, nunca la dirección ni el correo. */
async function fingerprint({ who, extra = "" }: Key) { const key = who ?? (await visitor()); return key && createHmac("sha256", process.env.SUPABASE_SECRET_KEY!).update(`${key}|${extra}`).digest("base64url"); }
/** Cuenta el intento y dice si se permite. */
export async function allow(rule: Rule, key: Key = {}): Promise<boolean> {
  const hash = await fingerprint(key); if (!hash) return true; const [max, seconds] = RULES[rule];
  const { data, error } = await createAdmin().rpc("rate_hit", { p_bucket: rule, p_key: hash, p_max: max, p_seconds: seconds });
  if (error) { console.error("[límite]", error.message); return true; } // una falla del contador no debe cerrar el sitio
  return data as boolean;
}
/** Devuelve un intento correcto: así solo quedan contados los que fallan. */
export async function refund(rule: Rule, key: Key = {}) { const hash = await fingerprint(key); if (hash) await createAdmin().rpc("rate_refund", { p_bucket: rule, p_key: hash }); }
