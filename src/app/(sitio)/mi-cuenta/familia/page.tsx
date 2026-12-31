import { Family } from "@/components/account/forms";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
export default async function Page() { const me = await requireUser(); const sb = await createClient(); const { data } = await sb.from("v_students").select("*").eq("guardian_id", me.id).eq("active", true).order("full_name"); return <><p className="mb-6 max-w-2xl text-soft">Registra a tus hijos o familiares para inscribirlos en la escuela formativa y otras actividades.</p><Family students={data ?? []} /></>; }
