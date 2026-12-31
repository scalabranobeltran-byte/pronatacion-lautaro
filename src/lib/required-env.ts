/** Claves sin las que el sitio abre, pero no puede guardar reservas. Se revisan al construir: es preferible no publicar a publicar algo que falla en silencio. */
export function missingEnv(env: Record<string, string | undefined>): string[] {
  const out = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SITE_URL", "SUPABASE_SECRET_KEY"].filter((k) => !env[k]?.trim()).map((k) => `Falta ${k}.`);
  if (env.SUPABASE_SECRET_KEY?.trim().startsWith("sb_publishable_")) out.push("SUPABASE_SECRET_KEY tiene la clave pública: debe ser la que empieza con sb_secret_.");
  return out;
}
