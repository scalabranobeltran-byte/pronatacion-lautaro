"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cancelBooking, rescheduleBooking } from "@/app/actions/booking";
import { Alert, Button, Dialog } from "@/components/ui";
import { addDays, hm, todayCL } from "@/lib/utils";
import type { BookingView } from "@/lib/types";
import { Calendar, pageEnd, pageStart, SlotGrid, useAvailability } from "./calendar";
import { safely } from "@/lib/safely";
export function ManageBooking({ b, horizon }: { b: BookingView; horizon: number }) {
  const router = useRouter(); const [open, setOpen] = useState<"" | "cancel" | "move">(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const today = todayCL();
  const [from, setFrom] = useState(() => pageStart(today)); const [date, setDate] = useState<string | null>(null); const [time, setTime] = useState<string | null>(null);
  const { slots } = useAvailability(open === "move" ? b.activity_id : undefined, from, pageEnd(from));
  const run = async (f: () => ReturnType<typeof cancelBooking>) => { setBusy(true); setErr(""); const r = await safely(f()); setBusy(false); if (r.ok) { setOpen(""); router.refresh(); } else setErr(r.error); };
  if (!b.can_cancel && !b.can_reschedule) return null;
  return <div className="flex flex-wrap gap-3">{b.can_reschedule && <Button variant="outline" onClick={() => setOpen("move")}>Reagendar</Button>}{b.can_cancel && <Button variant="dangerGhost" onClick={() => setOpen("cancel")}>Cancelar reserva</Button>}
    <Dialog open={open === "cancel"} onOpenChange={(o) => !o && setOpen("")} title="¿Cancelar esta reserva?" description="Tu cupo quedará disponible para otra persona. Esta acción no se puede deshacer.">{err && <Alert tone="red" className="mb-4">{err}</Alert>}<div className="grid gap-2 sm:grid-cols-2"><Button variant="outline" onClick={() => setOpen("")}>Mantener reserva</Button><Button variant="danger" loading={busy} onClick={() => run(() => cancelBooking(b.token))}>Sí, cancelar</Button></div></Dialog>
    <Dialog open={open === "move"} onOpenChange={(o) => !o && setOpen("")} title="Reagendar" description="Elige una nueva fecha y horario." wide><div className="grid gap-6 md:grid-cols-2"><Calendar start={from} setStart={setFrom} value={date} onChange={(d) => { setDate(d); setTime(null); }} slots={slots} min={today} max={addDays(today, horizon)} allowed={() => true} /><div>{date ? <SlotGrid name="Horario" slots={slots?.filter((s) => s.date === date) ?? []} value={time} onChange={setTime} people={b.people} /> : <p className="text-soft">Elige un día.</p>}</div></div>{err && <Alert tone="red" className="mt-4">{err}</Alert>}<Button className="mt-5 w-full" size="lg" disabled={!date || !time} loading={busy} onClick={() => run(() => rescheduleBooking(b.token, date!, hm(time)))}>Confirmar nuevo horario</Button></Dialog></div>;
}
