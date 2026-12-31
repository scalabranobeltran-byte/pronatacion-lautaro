"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, type FieldValues } from "react-hook-form";
import type { z } from "zod";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { Result, Row } from "@/lib/types";
import { safely } from "@/lib/safely";

export type FieldSpec = { name: string; label: string; type?: string; options?: [string, string][]; hint?: string; placeholder?: string; autoComplete?: string; half?: boolean; min?: string | number; max?: string | number; days?: boolean };
/** Formulario declarativo: React Hook Form + Zod en el cliente; la acción vuelve a validar en el servidor. */
export function SmartForm({ schema, fields, defaults, action, submit, onDone, children }: { schema: z.ZodType; fields: FieldSpec[]; defaults?: Row; action: (d: unknown) => Promise<Result>; submit: string; onDone?: () => void; children?: React.ReactNode }) {
  const { register, handleSubmit, reset, watch, setValue, formState: { errors, isSubmitting } } = useForm<FieldValues>({ resolver: zodResolver(schema as never) as never, defaultValues: { ...Object.fromEntries(fields.map((f) => [f.name, f.days ? [] : (f.options?.[0]?.[0] ?? "")])), ...defaults } });
  const [res, setRes] = useState<Result | null>(null);
  return (
    <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit(async (d) => { setRes(null); const r = await safely(action(d)); if (r) { setRes(r); if (r.ok) { reset(); onDone?.(); } } })}>
      {fields.map((f) => {
        const err = errors[f.name]?.message as string | undefined, cls = cn("sm:col-span-2", f.half && "sm:col-span-1");
        if (f.days) { const val = (watch(f.name) ?? []) as number[]; return (
          <fieldset key={f.name} className={cls}><legend className="mb-1.5 text-sm font-bold text-navy">{f.label}</legend><div className="flex flex-wrap gap-2">{["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d, i) => { const on = val.includes(i + 1); return <button type="button" key={d} aria-pressed={on} onClick={() => setValue(f.name, on ? val.filter((x) => x !== i + 1) : [...val, i + 1], { shouldValidate: true })} className={cn("h-11 min-w-13 rounded-xl border px-3 text-sm font-bold", on ? "border-sport bg-sport text-white" : "hover:bg-mist")}>{d}</button>; })}</div>{err && <p className="mt-1.5 text-[13px] font-semibold text-bad">{err}</p>}</fieldset>); }
        const p = { ...register(f.name), placeholder: f.placeholder, autoComplete: f.autoComplete, min: f.min, max: f.max };
        return <Field key={f.name} label={f.label} hint={f.hint} error={err} className={cls}>{f.options ? <Select {...p}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select> : f.type === "textarea" ? <Textarea {...p} /> : <Input type={f.type ?? "text"} {...p} />}</Field>;
      })}
      {res && <Alert tone={res.ok ? "green" : "red"} className="sm:col-span-2">{res.ok ? res.message ?? "Guardado." : res.error}</Alert>}
      <div className="sm:col-span-2"><Button loading={isSubmitting} className="w-full" size="lg">{submit}</Button>{children}</div>
    </form>
  );
}
