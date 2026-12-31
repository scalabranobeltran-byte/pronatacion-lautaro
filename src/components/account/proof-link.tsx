"use client";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { getProofUrl } from "@/app/actions/proof";
import { Button, Dialog } from "@/components/ui";
import { safely } from "@/lib/safely";
/** Muestra el comprobante con una URL firmada de 5 minutos. */
export function ProofLink({ paymentId, label = "Ver comprobante" }: { paymentId: string; label?: string }) {
  const [d, setD] = useState<{ url: string; mime: string } | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  return <><Button variant="outline" size="sm" loading={busy} onClick={async () => { setBusy(true); setErr(""); const r = await safely(getProofUrl(paymentId)); setBusy(false); if (r.ok) setD(r.data!); else setErr(r.error); }}>{label}</Button>{err && <span className="text-sm text-bad">{err}</span>}
    <Dialog open={!!d} onOpenChange={(o) => !o && setD(null)} title="Comprobante" wide>{d && <>{d.mime === "application/pdf" ? <iframe src={d.url} title="Comprobante en PDF" className="h-[65dvh] w-full rounded-xl border" /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={d.url} alt="Comprobante" className="mx-auto max-h-[65dvh] rounded-xl" />}<a href={d.url} target="_blank" rel="noopener" className="mt-3 inline-flex items-center gap-1.5 font-bold text-sport">Abrir en otra pestaña<ExternalLink className="size-4" /></a></>}</Dialog></>;
}
