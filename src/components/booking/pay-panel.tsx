"use client";
import { useRouter } from "next/navigation";
import { Camera, Check, Clock, Copy, FileText, ImageUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { uploadProof } from "@/app/actions/booking";
import { Alert, Button, Card } from "@/components/ui";
import { clp, cn } from "@/lib/utils";
import type { BookingView } from "@/lib/types";
import { copyText } from "./copy-text";

const LIMIT = 3.8 * 1024 * 1024;
/** Reduce fotos de celular antes de subirlas: ahorra datos y respeta el límite del servidor. */
async function shrink(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || (file.size < 900_000 && /jpeg|png/.test(file.type))) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas"); c.width = bmp.width * k; c.height = bmp.height * k; c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85)); return b ? new File([b], "comprobante.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}
export function Countdown({ until, serverNow }: { until: string; serverNow: string }) {
  const router = useRouter(); const [left, setLeft] = useState(() => +new Date(until) - +new Date(serverNow));
  useEffect(() => { const skew = +new Date(serverNow) - Date.now(); let done = false; const t = setInterval(() => { const l = +new Date(until) - Date.now() - skew; setLeft(l); if (l <= 0 && !done) { done = true; clearInterval(t); setTimeout(() => router.refresh(), 800); } }, 1000); return () => clearInterval(t); }, [until, serverNow, router]);
  const s = Math.max(0, Math.floor(left / 1000)), low = s < 180;
  return <div role="timer" className={cn("flex items-center gap-3 rounded-2xl px-5 py-4", low ? "bg-warn-bg text-warn" : "bg-[#E1F1FA] text-sport-dark")}><Clock className="size-6 shrink-0" /><span className="flex-1 text-sm font-semibold leading-snug">Tu cupo está apartado. Adjunta el comprobante antes de que termine el tiempo.</span><strong className="text-3xl font-extrabold tabular-nums">{s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}` : Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</strong></div>;
}

export function PayPanel({ b }: { b: BookingView }) {
  const router = useRouter(); const input = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null); const [copied, setCopied] = useState(""); const [file, setFile] = useState<File | null>(null); const [url, setUrl] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { if (!file?.type.startsWith("image/")) { setUrl(""); return; } const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file]);
  const rows: [string, string][] = b.bank ? [["Titular", b.bank.holder], ["RUT", b.bank.rut], ["Banco", b.bank.bank], ["Tipo de cuenta", b.bank.account_type], ["Número de cuenta", b.bank.account_number], ["Correo", b.bank.email]] : [];
  const copy = async (k: string, t: string) => { if (await copyText(t)) { setCopied(k); setTimeout(() => setCopied(""), 2000); } };
  const all = [...rows.map(([k, v]) => `${k}: ${v}`), `Monto: ${clp(b.total)}`, `Mensaje: ${b.code}`].join("\n");
  async function send() { if (!file) return; setBusy(true); setErr(""); const f = await shrink(file); if (f.size > LIMIT) { setBusy(false); setErr("El archivo supera los 3,8 MB. Prueba con una captura de pantalla."); return; } const d = new FormData(); d.append("file", f); try { const r = await uploadProof(b.token, d); if (!r.ok) setErr(r.error); else { window.scrollTo({ top: 0 }); router.refresh(); } } catch { setErr("Se cortó la conexión. Tu cupo sigue apartado: intenta nuevamente."); } setBusy(false); }
  const take = (e: React.ChangeEvent<HTMLInputElement>) => { setErr(""); const f = e.target.files?.[0]; if (f) setFile(f); e.target.value = ""; };
  return <div className="space-y-5">
    {b.status === "pendiente_pago" && b.expires_at && <Countdown until={b.expires_at} serverNow={b.server_now} />}
    {b.status === "comprobante_solicitado" && <Alert tone="orange"><strong>Necesitamos un nuevo comprobante.</strong> {b.status_reason} Tu cupo sigue apartado.</Alert>}
    <Card className="p-5 sm:p-7"><h2 className="text-xl font-extrabold">1. Transfiere {clp(b.total)}</h2>
      {rows.length ? <><dl className="mt-4 divide-y rounded-2xl border">{[...rows, ["Monto", clp(b.total)] as [string, string], ["Mensaje", b.code] as [string, string]].map(([k, v]) => <div key={k} className="relative py-1.5 pl-4 pr-14 sm:flex sm:min-h-14 sm:items-center sm:gap-3"><dt className="text-[13px] text-soft sm:w-32 sm:shrink-0 sm:text-sm">{k}</dt><dd className="min-w-0 font-bold text-navy [overflow-wrap:anywhere]">{v}<button className="absolute right-1.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-sport hover:bg-mist" aria-label={`Copiar ${k.toLowerCase()}`} onClick={() => copy(k, k === "Monto" ? String(b.total) : v)}>{copied === k ? <Check className="size-5 text-ok" /> : <Copy className="size-5" />}</button></dd></div>)}</dl>
        <Button variant="navy" size="lg" className="mt-4 w-full" onClick={() => copy("all", all)}>{copied === "all" ? <><Check />Datos copiados</> : <><Copy />Copiar todos los datos</>}</Button></> : <Alert tone="orange" className="mt-4">El centro aún no publica sus datos bancarios. Escríbenos por WhatsApp para coordinar el pago.</Alert>}</Card>
    <Card className="p-5 sm:p-7"><h2 className="text-xl font-extrabold">2. Adjunta el comprobante</h2><p className="mt-1 text-sm text-soft">Foto, captura de pantalla o PDF. El equipo revisará el pago antes de confirmar.</p>
      <input ref={input} type="file" accept="image/jpeg,image/png,application/pdf" className="sr-only" tabIndex={-1} aria-label="Comprobante de transferencia" onChange={take} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Foto del comprobante" onChange={take} />
      {file && <div className="mt-4 grid place-items-center gap-2 rounded-2xl border bg-mist p-4 text-center">{url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt="Vista previa del comprobante" className="max-h-60 rounded-xl" /> : <FileText className="size-9 text-sport" />}<strong className="max-w-full truncate text-navy">{file.name}</strong></div>}
      {/* La cámara se ofrece solo en equipos táctiles; en un computador se arrastra o se elige el archivo. */}
      <div className="mt-4 grid gap-3 [@media(pointer:coarse)]:grid-cols-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setErr(""); setFile(e.dataTransfer.files[0] ?? null); }}>{([[camera, Camera, "Tomar foto", "Con tu cámara", "hidden [@media(pointer:coarse)]:grid"], [input, ImageUp, file ? "Cambiar archivo" : "Elegir archivo", "Galería, JPG, PNG o PDF", "grid"]] as const).map(([r, I, t, d, c]) => <button key={d} type="button" onClick={() => r.current?.click()} className={cn("place-items-center gap-1 rounded-2xl border-2 border-dashed border-sport/50 bg-mist px-3 text-center transition hover:border-sport", file ? "py-3" : "py-6", c)}><I className="size-8 text-sport" strokeWidth={1.7} /><strong className="mt-1 text-navy">{t}</strong><span className="text-[13px] text-soft">{d}</span></button>)}</div>
      {err && <Alert tone="red" className="mt-3">{err}</Alert>}<Button size="lg" className="mt-4 w-full" disabled={!file} loading={busy} onClick={send}>Enviar comprobante</Button></Card></div>;
}
/** Refresca mientras se espera una decisión del equipo. */
export function AutoRefresh({ ms = 20000 }: { ms?: number }) { const r = useRouter(); useEffect(() => { const t = setInterval(() => document.visibilityState === "visible" && r.refresh(), ms); return () => clearInterval(t); }, [r, ms]); return null; }
