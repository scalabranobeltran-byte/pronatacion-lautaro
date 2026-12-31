import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Renueva la sesión y exige inicio de sesión en áreas privadas. El permiso por rol se valida en cada layout, acción y en RLS. */
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  const path = req.nextUrl.pathname;
  if (!user && (path.startsWith("/admin") || path.startsWith("/mi-cuenta"))) {
    const url = req.nextUrl.clone(); url.pathname = "/ingresar"; url.search = `?volver=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }
  return res;
}
export const config = { matcher: ["/((?!_next/|img/|api/cron|favicon|icon|.*\\.(?:png|jpg|svg|ico|webmanifest)$).*)"] };
