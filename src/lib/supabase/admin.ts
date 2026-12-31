import "server-only";
import { createClient } from "@supabase/supabase-js";
/** Omite RLS. Usar solo en servidor y para lo mínimo: subir comprobantes validados y despachar correos. */
export const createAdmin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
