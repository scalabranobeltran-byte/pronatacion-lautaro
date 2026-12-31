import "server-only";
import { createAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
type Fn = "create_booking" | "quote_booking" | "submit_contact" | "submit_rental" | "join_waitlist";
/** Llama a la base con la identidad ya verificada de quien visita. Estas funciones no se pueden usar directamente desde fuera del sitio. */
export async function webCall(fn: Fn, p: object) {
  const sb = await createClient(), { data } = await sb.auth.getClaims(), c = data?.claims;
  return createAdmin().rpc("web_call", { p_fn: fn, p, p_user: c?.sub ?? null, p_aal: c?.aal ?? null });
}
