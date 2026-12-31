import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { missingEnv } from "./src/lib/required-env";
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ws = supabase.replace(/^http/, "ws");
const dev = process.env.NODE_ENV !== "production";
const csp = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase}`, "font-src 'self' data:", `connect-src 'self' ${supabase} ${ws}`,
  `frame-src https://www.google.com ${supabase}`, "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join("; ");
const config: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "4.4mb" } }, // límite de Vercel: 4,5 MB por solicitud
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "Content-Security-Policy", value: csp }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    ] }, { source: "/videos/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] }, { source: "/reserva/:token*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Robots-Tag", value: "noindex" }] }];
  },
};
export default (phase: string) => {
  const missing = phase === PHASE_PRODUCTION_BUILD && (process.env.NETLIFY || process.env.VERCEL) ? missingEnv(process.env) : [];
  if (missing.length) throw new Error(`No se publicó. ${missing.join(" ")} Corrígelo en las variables de entorno del hosting y vuelve a desplegar.`);
  return config;
};
