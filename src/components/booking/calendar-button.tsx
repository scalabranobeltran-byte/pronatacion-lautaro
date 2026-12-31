"use client";
import { CalendarPlus, Download, ExternalLink } from "lucide-react";
import { useState } from "react";
import { Button, Dialog } from "@/components/ui";
export function CalendarButton({ token, google, many }: { token: string; google: string | null; many: boolean }) {
  const [open, setOpen] = useState(false), row = "flex min-h-16 items-center gap-4 rounded-2xl border-2 border-line px-4 py-3 text-left transition hover:border-aqua";
  return <><Button variant="outline" size="lg" className="px-3" onClick={() => setOpen(true)}><CalendarPlus />Agregar al calendario</Button>
    <Dialog open={open} onOpenChange={setOpen} title="Agregar al calendario" description={many ? "El archivo incluye todas tus sesiones; Google Calendar agrega la próxima." : undefined}><div className="grid gap-3">
      {google && <a href={google} target="_blank" rel="noopener" className={row} onClick={() => setOpen(false)}><ExternalLink className="size-6 shrink-0 text-sport" /><span><strong className="block text-navy">Google Calendar</strong><span className="text-sm text-soft">Se abre en una pestaña nueva</span></span></a>}
      <a href={`/reserva/${token}/calendario.ics`} className={row} onClick={() => setOpen(false)}><Download className="size-6 shrink-0 text-sport" /><span><strong className="block text-navy">iPhone, Mac, Outlook u otro</strong><span className="text-sm text-soft">Descarga el archivo de calendario</span></span></a></div></Dialog></>;
}
