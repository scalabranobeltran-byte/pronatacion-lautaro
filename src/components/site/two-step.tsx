"use client";
import { useState } from "react";
import { startTwoStep, verifyTwoStep } from "@/app/actions/auth";
import { Alert, Button } from "@/components/ui";
import { codeSchema } from "@/lib/schemas";
import { SmartForm } from "./form";
import { safely } from "@/lib/safely";
export function TwoStep({ factor }: { factor: string | null }) {
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(""), id = factor ?? setup?.id;
  const start = async () => { setBusy(true); setErr(""); const r = await safely(startTwoStep()); setBusy(false); if (r.ok) setSetup(r.data!); else setErr(r.error); };
  return <div className="grid gap-5">
    {!factor && !setup && <><ol className="grid gap-3 text-sm">{["Instala en tu teléfono Google Authenticator o Microsoft Authenticator. Son gratis.", "Presiona el botón y escanea el código con esa aplicación.", "Escribe los 6 números que aparecen."].map((t, i) => <li key={t} className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-navy text-xs font-bold text-white">{i + 1}</span><span className="pt-1">{t}</span></li>)}</ol><Button onClick={start} loading={busy}>Mostrar el código para escanear</Button></>}
    {err && <Alert tone="red">{err}</Alert>}
    {/* eslint-disable-next-line @next/next/no-img-element -- imagen generada en el momento, no pasa por el optimizador */}
    {setup && <div className="rounded-2xl border bg-white p-5 text-center"><img src={setup.qr} alt="Código para escanear con la aplicación del teléfono" width={264} height={264} className="mx-auto h-auto max-w-full" /><p className="mt-3 text-sm text-soft">¿No puedes escanearlo? Escribe esta clave en la aplicación:</p><p className="mt-1 select-all break-all font-mono text-sm font-bold text-navy">{setup.secret}</p><p className="mt-3 text-xs text-soft">No la compartas ni le saques una foto.</p></div>}
    {id && <SmartForm schema={codeSchema} submit="Entrar al panel" action={(d) => verifyTwoStep(id, d)} fields={[{ name: "code", label: "Código de 6 números", autoComplete: "one-time-code", placeholder: "123 456" }]} />}
  </div>;
}
