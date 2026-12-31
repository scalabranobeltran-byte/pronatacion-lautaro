"use client";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui";
/** Usa el menú de compartir del teléfono; si no existe, abre WhatsApp para elegir a quién enviarla. */
export function ShareButton({ text, url, className }: { text: string; url: string; className?: string }) {
  return <Button type="button" variant="outline" size="lg" className={className} onClick={async () => {
    if (navigator.share) try { await navigator.share({ title: "PRONATACIÓN Pioneros Lautaro", text, url }); return; } catch (e) { if ((e as DOMException).name === "AbortError") return; } // la persona cerró el menú
    Object.assign(document.createElement("a"), { href: `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, target: "_blank", rel: "noopener" }).click();
  }}><Share2 />Compartir ubicación</Button>;
}
