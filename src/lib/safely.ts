import type { Result } from "@/lib/types";
export const CUT = "No pudimos comunicarnos con el sitio. Revisa tu conexión e intenta nuevamente.";
/** Si se corta la señal o falla el servidor, la acción se rechaza en vez de responder: sin esto el botón quedaría cargando para siempre y sin aviso. */
export async function safely<R extends Result<unknown> | void>(action: Promise<R>, error = CUT): Promise<R | { ok: false; error: string }> {
  try { return await action; } catch (e) {
    if (String((e as { digest?: unknown })?.digest).startsWith("NEXT_")) throw e; // redirecciones de Next: no son fallas
    return { ok: false, error };
  }
}
