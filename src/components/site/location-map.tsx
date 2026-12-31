"use client";
import { ExternalLink, MapPin, Maximize2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Mapa de Google. "Ampliar" usa toda la ventana sin recargarlo: así funciona también en iPhone, que no permite la pantalla completa nativa. */
export function LocationMap({ src, link, className }: { src: string; link: string | null; className?: string }) {
  const [big, setBig] = useState(false); const [ready, setReady] = useState(false); const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!big) return; const old = document.body.style.overflow; document.body.style.overflow = "hidden"; const b = btn.current; b?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setBig(false); addEventListener("keydown", esc);
    return () => { document.body.style.overflow = old; removeEventListener("keydown", esc); b?.focus(); };
  }, [big]);
  // Los controles van fuera del mapa: las condiciones de Google no permiten tapar su logo ni sus avisos.
  const bar = "inline-flex min-h-12 items-center gap-2 whitespace-nowrap px-2 text-sm font-bold text-white hover:text-aqua max-[359px]:text-[13px] max-[359px]:[&_svg]:hidden sm:px-4";
  return <div className={cn("relative min-h-[356px] lg:min-h-[456px]", className)}>
    <div role={big ? "dialog" : undefined} aria-modal={big || undefined} aria-label={big ? "Mapa ampliado" : undefined} className={cn("flex flex-col bg-[#DCEAF2]", big ? "fixed inset-0 z-[70] bg-navy pb-[env(safe-area-inset-bottom)]" : "absolute inset-0 rounded-3xl shadow-card")}>
      <div className="relative min-h-0 flex-1"><p className={cn("absolute inset-0 grid place-content-center justify-items-center gap-3 px-6 text-center font-semibold text-soft transition-opacity", ready && "opacity-0")} aria-hidden={ready}><MapPin className="size-9 text-sport motion-safe:animate-bounce" />Cargando el mapa…</p>
        <iframe src={src} title="Mapa con la ubicación de Pronatación Pioneros Lautaro" loading="lazy" allowFullScreen onLoad={() => setReady(true)} className="absolute inset-0 size-full border-0" />
        {/* Esquinas dibujadas encima: recortar un iframe en redondo deja manchas negras en algunas pantallas. */}
        {!big && <><i aria-hidden className="pointer-events-none absolute -left-px -top-px size-6 bg-[radial-gradient(circle_at_100%_100%,transparent_23.5px,#fff_24px)]" /><i aria-hidden className="pointer-events-none absolute -right-px -top-px size-6 bg-[radial-gradient(circle_at_0_100%,transparent_23.5px,#fff_24px)]" /></>}</div>
      <div className={cn("flex shrink-0 items-center justify-between bg-navy px-1 py-1 sm:px-2", !big && "rounded-b-3xl")}>{link ? <a href={link} target="_blank" rel="noopener" className={bar}><ExternalLink className="size-4" />Ver en Google Maps</a> : <span />}
        <button ref={btn} type="button" onClick={() => setBig(!big)} className={bar}>{big ? <><X className="size-4" />Cerrar mapa</> : <><Maximize2 className="size-4" />Ampliar mapa</>}</button></div>
    </div>
  </div>;
}
