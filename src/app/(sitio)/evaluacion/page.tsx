import type { Metadata } from "next";
import Link from "next/link";
import { EvaluationForm } from "@/components/account/forms";
import { EvaluationNote, PageHead } from "@/components/site/blocks";
import { Button, Card, StatusBadge } from "@/components/ui";
import { getMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
export const metadata: Metadata = { title: "Evaluación previa" };
export default async function Page() {
  const me = await getMe(); const sb = await createClient();
  const { data: students } = me ? await sb.from("v_students").select("*").eq("guardian_id", me.id).eq("active", true).order("full_name") : { data: null };
  return <><PageHead title="Evaluación previa" image="/img/escuela.jpg">Un paso breve para ubicar a cada alumno en el nivel correcto.</PageHead>
    <div className="wrap max-w-3xl space-y-6 py-12"><EvaluationNote cta={false} />{!me ? <Card className="p-8 text-center"><h2 className="text-xl font-extrabold">Crea tu cuenta para solicitarla</h2><p className="mt-2 text-soft">Así guardamos el resultado y podrás inscribir al alumno apenas esté aprobado.</p><div className="mt-5 flex flex-wrap justify-center gap-3"><Button asChild><Link href="/registro">Crear cuenta</Link></Button><Button asChild variant="outline"><Link href="/ingresar?volver=/evaluacion">Ya tengo cuenta</Link></Button></div></Card>
      : <Card className="p-6 sm:p-8"><h2 className="mb-5 text-xl font-extrabold">Solicitar evaluación</h2>{students?.length ? <><ul className="mb-6 divide-y rounded-xl border">{students.map((s) => <li key={s.id} className="flex items-center justify-between p-4"><span><strong>{s.full_name}</strong> <span className="text-soft">· {s.age} años</span></span>{s.evaluation ? <StatusBadge status={s.evaluation} /> : <span className="text-sm text-soft">Sin evaluación</span>}</li>)}</ul><EvaluationForm students={students.filter((s) => !["solicitada", "agendada", "aprobada"].includes(s.evaluation))} /></> : <p className="text-soft">Primero registra al alumno en <Link className="font-bold text-sport underline" href="/mi-cuenta/familia">Mi familia</Link>. Si eres tú, agrégate como “Yo”.</p>}</Card>}</div></>;
}
