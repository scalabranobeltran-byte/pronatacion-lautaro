/** Solo rutas internas: evita redirecciones abiertas (//sitio-malicioso, /\sitio). */
export const safePath = (p: string | null | undefined, fallback: string) => (p && /^\/(?![/\\])[^\s]*$/.test(p) ? p : fallback);
