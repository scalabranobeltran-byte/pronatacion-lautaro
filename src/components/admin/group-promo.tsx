"use client";
import { Gift } from "lucide-react";
import { useState } from "react";
import { saveGroupPromo } from "@/app/actions/admin";
import { Alert, Badge, Button, Card, Field, Input } from "@/components/ui";
import { clp, cn, fmtShort, todayCL } from "@/lib/utils";
import type { Row } from "@/lib/types";
import { useAct } from "./kit";

type Pass = { id: string; name: string; price: number };
const N = 5;
/** Qué ve hoy el cliente, según lo guardado. */
function stateOf(p: Row | null, today: string): ["green" | "gray" | "orange", string] {
  if (!p?.active) return ["gray", "Desactivada"];
  if (p.starts_on && p.starts_on > today) return ["orange", `Comienza el ${fmtShort(p.starts_on)}`];
  if (p.ends_on && p.ends_on < today) return ["gray", `Terminó el ${fmtShort(p.ends_on)}`];
  if (p.max_uses && p.uses >= p.max_uses) return ["orange", "Alcanzó su límite de usos"];
  return ["green", "Activa"];
}

/** Promoción "Pagan 4 y la quinta persona entra gratis" de nado libre: nace desactivada y solo se enciende desde aquí. */
export function GroupPromoCard({ promo, passes }: { promo: Row | null; passes: Pass[] }) {
  const { busy, run, note } = useAct(), [tone, label] = stateOf(promo, todayCL());
  const [v, setV] = useState({ active: !!promo?.active, starts_on: promo?.starts_on ?? "", ends_on: promo?.ends_on ?? "", plan_ids: (promo?.plan_ids ?? passes.map((p) => p.id)) as string[], max_uses: promo?.max_uses ?? "", max_uses_per_customer: promo?.max_uses_per_customer ?? "", max_free_people: promo?.max_free_people ?? "" });
  const set = (o: Partial<typeof v>) => setV({ ...v, ...o }), num = (k: "max_uses" | "max_uses_per_customer" | "max_free_people") => ({ type: "number", min: 1, inputMode: "numeric" as const, placeholder: "Sin límite", value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: e.target.value }) });
  const list = passes.filter((p) => v.plan_ids.includes(p.id));
  return <Card className="mb-6 overflow-hidden"><form noValidate onSubmit={(e) => { e.preventDefault(); run(() => saveGroupPromo(v)); }}>
    <div className="flex flex-wrap items-center gap-4 border-b p-5 sm:px-6"><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-foam text-sport"><Gift /></span>
      <div className="min-w-0 flex-1 basis-60"><h2 className="text-lg font-extrabold">Pagan 4 y la quinta persona entra gratis</h2><p className="text-sm text-soft">Nado libre, en una misma reserva. La persona gratis también ocupa un cupo.</p></div>
      <Badge tone={tone} className="px-3 py-1.5 text-sm">{label}</Badge></div>
    <div className="grid gap-6 p-5 sm:px-6 lg:grid-cols-[1.4fr_1fr]"><div className="grid content-start gap-4 sm:grid-cols-2">
        <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-xl border bg-mist px-4 font-bold text-navy sm:col-span-2">Ofrecer la promoción en las reservas<input type="checkbox" role="switch" className="peer sr-only" checked={v.active} onChange={(e) => set({ active: e.target.checked })} /><span aria-hidden className="relative h-8 w-14 shrink-0 rounded-full bg-[#8A97A8] transition-colors after:absolute after:left-1 after:top-1 after:size-6 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-ok peer-checked:after:translate-x-6 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sport" /></label>
        <Field label="Vigente desde" hint="Vacío = desde hoy."><Input type="date" value={v.starts_on} onChange={(e) => set({ starts_on: e.target.value })} /></Field><Field label="Vigente hasta" hint="Vacío = sin fecha de término."><Input type="date" min={v.starts_on || undefined} value={v.ends_on} onChange={(e) => set({ ends_on: e.target.value })} /></Field>
        <fieldset className="sm:col-span-2"><legend className="mb-1.5 text-sm font-bold text-navy">Duración aplicable</legend><div className="grid grid-cols-2 gap-2">{passes.map((p) => { const on = v.plan_ids.includes(p.id); return <label key={p.id} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 font-semibold", on && "border-sport bg-foam")}><input type="checkbox" className="size-5 accent-sport" checked={on} onChange={() => set({ plan_ids: on ? v.plan_ids.filter((x) => x !== p.id) : [...v.plan_ids, p.id] })} />{p.name}</label>; })}</div></fieldset>
        <Field label="Usos totales"><Input {...num("max_uses")} /></Field><Field label="Usos por cliente" hint="Se controla por correo."><Input {...num("max_uses_per_customer")} /></Field>
        <Field label="Entradas gratis por reserva" hint="Sin límite: una por cada 5 personas." className="sm:col-span-2"><Input {...num("max_free_people")} /></Field></div>
      <div className="rounded-2xl bg-mist p-5"><h3 className="font-extrabold">Así se calcula</h3>{list.length ? <div className="mt-3 divide-y">{list.map((p) => <dl key={p.id} className="space-y-1 py-3 text-[15px] first:pt-0"><div className="flex justify-between gap-3"><dt className="text-soft">{p.name}, {N} personas</dt><dd className="font-bold text-navy">{clp(p.price * N)}</dd></div><div className="flex justify-between gap-3 text-ok"><dt>Descuento</dt><dd className="font-bold">−{clp(p.price)}</dd></div><div className="flex justify-between gap-3 font-extrabold text-navy"><dt>Total</dt><dd>{clp(p.price * (N - 1))}</dd></div></dl>)}</div> : <p className="mt-2 text-soft">Elige al menos una duración.</p>}
        <p className="mt-2 border-t pt-3 text-sm text-soft">Reservas vigentes que la usan: <strong className="text-navy">{promo?.uses ?? 0}</strong></p></div></div>
    <div className="flex flex-wrap items-center gap-4 border-t p-5 sm:px-6"><Button loading={busy}>Guardar promoción</Button>{!v.active && promo?.active && <span className="text-sm text-soft">Al guardar dejará de ofrecerse. Las reservas ya hechas mantienen su descuento.</span>}</div></form>{note && <div className="px-5 pb-5 sm:px-6">{note}</div>}{!passes.length && <Alert tone="orange" className="m-5">No hay pases de nado libre activos.</Alert>}</Card>;
}
