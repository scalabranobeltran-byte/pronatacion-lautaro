/** Traduce errores de PostgreSQL / Supabase a mensajes que una persona entiende. Nunca expone detalles internos. */
export function friendly(e: { code?: string; message?: string } | null | undefined): string {
  if (!e) return "Ocurrió un error inesperado.";
  if (e.code === "PN001") return e.message!;
  if (e.code === "42501") return "No tienes permiso para realizar esta acción.";
  if (e.code === "23P01") return "Ese carril ya está ocupado por otra actividad en un horario que se cruza.";
  if (e.code === "23505") return "Ya existe un registro con esos datos.";
  if (e.code === "23503") return "No se puede eliminar: hay registros asociados. Desactívalo en su lugar.";
  if (e.code === "23514" || e.code?.startsWith("22")) return "Revisa los datos ingresados.";
  const m = e.message ?? "";
  if (/invalid login/i.test(m)) return "Correo o contraseña incorrectos.";
  if (/email not confirmed/i.test(m)) return "Confirma tu correo antes de ingresar. Revisa tu bandeja de entrada.";
  if (/already registered/i.test(m)) return "Ya existe una cuenta con ese correo.";
  if (/rate limit|too many/i.test(m)) return "Demasiados intentos. Espera unos minutos.";
  if (/different from the old/i.test(m)) return "La nueva contraseña debe ser distinta de la anterior.";
  if (/fetch|network/i.test(m)) return "No pudimos conectar. Revisa tu conexión e intenta nuevamente.";
  console.error("[error]", e.code, m);
  return "No pudimos completar la acción. Intenta nuevamente.";
}
