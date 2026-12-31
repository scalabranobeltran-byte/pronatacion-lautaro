import { FileText, ReceiptText } from "lucide-react";
import { Badge, Card, Empty, StatusBadge } from "@/components/ui";
import { ProofLink } from "@/components/account/proof-link";
import { requireUser } from "@/lib/auth";
import { METHOD } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";
import { clp, fmtDateTime } from "@/lib/utils";
import type { Row } from "@/lib/types";
export default async function Page() {
  const me = await requireUser(); const sb = await createClient(); const { data } = await sb.from("v_payments").select("*").eq("user_id", me.id).order("created_at", { ascending: false });
  return data?.length ? <Card className="divide-y">{data.map((p: Row) => <div key={p.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 p-5"><FileText className="size-6 text-sport" /><div className="min-w-48 flex-1"><p className="font-extrabold text-navy">{p.activity} · {p.code}</p><p className="text-sm text-soft">{fmtDateTime(p.created_at)} · {METHOD[p.method]}</p>{p.reason && <p className="text-sm font-semibold text-warn">{p.reason}</p>}</div>{p.proof_path && <ProofLink paymentId={p.id} />}{p.status === "comprobante_solicitado" ? <Badge tone="orange">Nuevo comprobante solicitado</Badge> : <StatusBadge status={p.status} />}<strong className="text-lg text-navy">{clp(p.amount)}</strong></div>)}</Card> : <Empty icon={<ReceiptText />} title="Aún no registras pagos">Aquí verás tus comprobantes y el estado de cada pago.</Empty>;
}
