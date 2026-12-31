import Link from "next/link";
import { CalendarX2, ChevronRight } from "lucide-react";
import { Card, Empty, StatusBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { clp, fmtShort } from "@/lib/utils";
import type { Row } from "@/lib/types";
export default async function Page() {
  const me = await requireUser(); const sb = await createClient(); const { data } = await sb.from("v_bookings").select("*").eq("user_id", me.id).order("created_at", { ascending: false }).limit(100);
  return data?.length ? <Card className="divide-y">{data.map((b: Row) => <Link key={b.id} href={`/reserva/${b.public_token}`} className="flex items-center gap-4 p-4 hover:bg-mist sm:p-5"><div className="min-w-0 flex-1"><p className="font-extrabold text-navy">{b.activity} · {b.plan}</p><p className="text-sm text-soft">{fmtShort(b.period_start)}{b.period_end !== b.period_start && ` al ${fmtShort(b.period_end)}`} · {b.start_time} · {b.code}</p><div className="mt-2 sm:hidden"><StatusBadge status={b.status} /></div></div><div className="hidden sm:block"><StatusBadge status={b.status} /></div><strong className="text-navy">{clp(b.total)}</strong><ChevronRight className="text-soft" /></Link>)}</Card> : <Empty icon={<CalendarX2 />} title="Todavía no tienes reservas"><Link className="font-bold text-sport underline" href="/reservar">Hacer mi primera reserva</Link></Empty>;
}
