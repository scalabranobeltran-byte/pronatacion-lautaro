import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BarChart3, Check, Lock, ReceiptText, UserCheck } from "lucide-react";
import { PageHead, PlanCard, SectionTitle } from "@/components/site/blocks";
import { Button, Card } from "@/components/ui";
import { getMe } from "@/lib/auth";
import { getCatalog } from "@/lib/data";
import { toContact, waLink } from "@/lib/contact";
export const metadata: Metadata = { title: "Convenios institucionales" };
export default async function Page() {
  const [{ activities, plans, orgId, settings }, me] = await Promise.all([getCatalog(), getMe()]);
  const mine = orgId ? plans.filter((p) => p.convenio_only) : [];
  return <><PageHead title="Convenios para empresas e instituciones" image="/img/piscina.jpg">Bienestar y actividad física para trabajadores, con tarifas preferenciales y una gestión simple para la organización.
      <div className="mt-7 flex flex-wrap gap-3"><Button asChild variant="aqua" size="lg"><a href={waLink(toContact(settings.contact), "Hola, me interesa un convenio para mi organización.")}>Solicitar un convenio</a></Button>{!orgId && <Button asChild variant="glass" size="lg"><Link href={me ? "/mi-cuenta/perfil#convenio" : "/ingresar?volver=/mi-cuenta/perfil"}>Soy trabajador con convenio</Link></Button>}</div></PageHead>
    <div className="wrap space-y-20 py-16">
      {mine.length > 0 ? <section><SectionTitle title="Tus tarifas de convenio">Disponibles porque tu organización validó tu cuenta.</SectionTitle><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{mine.map((p) => <PlanCard key={p.id} p={p} slug={activities.find((a) => a.id === p.activity_id)!.slug} />)}</div></section>
        : <Card className="flex flex-wrap items-center gap-5 p-6"><span className="grid size-12 place-items-center rounded-xl bg-mist text-sport"><Lock /></span><p className="min-w-60 flex-1 text-soft"><strong className="text-navy">Las tarifas de convenio son privadas.</strong> Se muestran al ingresar con una cuenta validada por tu organización.</p></Card>}
      <section><SectionTitle title="Cómo funciona" /><ol className="grid gap-8 md:grid-cols-3">{["La organización informa y valida a sus trabajadores.", "Cada trabajador selecciona su plan y horario.", "El valor se descuenta por planilla, según lo coordinado con la organización."].map((t, i) => <li key={t} className="border-t-2 border-sport pt-5"><span className="text-4xl font-extrabold text-sport">{i + 1}</span><p className="mt-2 text-lg font-semibold text-navy">{t}</p></li>)}</ol></section>
      <section className="overflow-hidden rounded-3xl bg-navy text-white"><div className="grid lg:grid-cols-2"><div className="p-8 sm:p-12"><h2 className="display text-3xl text-white">Evento mensual de hidrogimnasia sin costo</h2><p className="mt-3 text-white/75">El primer sábado de cada mes, para trabajadores de organizaciones en convenio y sujeto a disponibilidad.</p><ul className="mt-6 space-y-3">{["Ejercicios de bajo impacto", "Piscina temperada y techada", "Profesor guía certificado", "Chocolate caliente o café de cortesía al finalizar"].map((t) => <li key={t} className="flex gap-3"><Check className="size-5 shrink-0 text-aqua" />{t}</li>)}</ul></div><div className="relative min-h-80"><Image src="/img/hidrogimnasia.jpg" alt="Participantes de hidrogimnasia" fill sizes="(min-width:1024px) 50vw, 100vw" className="object-cover" /></div></div></section>
      <section><SectionTitle title="Pensado también para Recursos Humanos" /><div className="grid gap-8 md:grid-cols-3">{([[UserCheck, "Validación de trabajadores", "Un encargado de la organización aprueba quién accede al beneficio."], [BarChart3, "Reporte mensual", "Detalle de planes contratados y asistencia, exportable a Excel."], [ReceiptText, "Registro de pagos", "Seguimiento de los pagos institucionales de cada periodo."]] as const).map(([I, t, d]) => <div key={t}><I className="size-8 text-sport" strokeWidth={1.7} /><h3 className="mt-3 text-lg font-extrabold">{t}</h3><p className="mt-1 text-soft">{d}</p></div>)}</div></section>
    </div></>;
}
