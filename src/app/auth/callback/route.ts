import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safePath } from "@/lib/safe-path";
export async function GET(req: Request) {
  const url = new URL(req.url), code = url.searchParams.get("code"), next = safePath(url.searchParams.get("next"), "/mi-cuenta");
  if (code) { const sb = await createClient(); const { error } = await sb.auth.exchangeCodeForSession(code); if (!error) return NextResponse.redirect(new URL(next, url.origin)); }
  return NextResponse.redirect(new URL("/ingresar?aviso=enlace", url.origin));
}
