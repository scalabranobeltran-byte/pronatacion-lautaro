"use client";
import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const ANCHO = "/videos/pronatacion.mp4", VERTICAL = "/videos/pronatacion-movil.mp4"; // el vertical sigue a la nadadora escena por escena

/**
 * Fondo en video de la portada. La fotografía llega con la página (carga al instante y queda de respaldo);
 * el video se pide recién cuando lo demás terminó de cargar y aparece encima con un fundido de 800 ms.
 */
export function HeroVideo() {
  const box = useRef<HTMLDivElement>(null), video = useRef<HTMLVideoElement>(null), seen = useRef(true), wants = useRef(false);
  const [src, setSrc] = useState<string>(); const [on, setOn] = useState<boolean>(); // on: undefined hasta saber si corresponde reproducir
  const [shown, setShown] = useState(false); const [failed, setFailed] = useState(false);

  const pick = useCallback(() => setSrc(matchMedia("(max-width: 639px) and (orientation: portrait)").matches ? VERTICAL : ANCHO), []);
  const want = useCallback((v: boolean) => { wants.current = v; setOn(v); }, []);
  const sync = useCallback(() => {
    const v = video.current; if (!v) return;
    if (!wants.current || !seen.current) return v.pause();
    v.muted = true; // Safari exige que esté en silencio antes de reproducir solo
    v.play().catch((e: DOMException) => { if (e.name === "NotAllowedError") want(false); }); // p. ej. modo de ahorro de batería: queda la foto y el botón para reproducir
  }, [want]);

  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)"), tall = matchMedia("(max-width: 639px) and (orientation: portrait)");
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const start = () => { if (wants.current) pick(); }, turn = () => setSrc((s) => s && (tall.matches ? VERTICAL : ANCHO)), motion = () => { want(!calm.matches); if (wants.current) pick(); sync(); };
    want(!calm.matches && !saving);
    if (document.readyState === "complete") start(); else window.addEventListener("load", start, { once: true });
    const io = new IntersectionObserver(([e]) => { seen.current = e.isIntersecting; sync(); }, { threshold: 0.1 }); io.observe(box.current!);
    calm.addEventListener("change", motion); tall.addEventListener("change", turn);
    return () => { io.disconnect(); window.removeEventListener("load", start); calm.removeEventListener("change", motion); tall.removeEventListener("change", turn); };
  }, [pick, sync, want]);
  useEffect(() => { setShown(false); sync(); }, [src, sync]);

  return <>
    <div ref={box} className="absolute inset-0 -z-10 overflow-hidden">
      <Image src="/img/piscina.jpg" alt="Piscina semiolímpica techada de Pronatación en Lautaro" fill priority sizes="100vw" className="object-cover object-[50%_62%]" />
      {src && !failed && <video ref={video} key={src} src={src} muted loop playsInline preload="auto" disablePictureInPicture disableRemotePlayback tabIndex={-1} aria-hidden onPlaying={() => setShown(true)} onError={() => setFailed(true)}
        className={cn("absolute inset-0 size-full object-cover object-center transition-opacity duration-[800ms] ease-out sm:max-lg:object-[58%_50%]", shown ? "opacity-100" : "opacity-0")} />}
      <div className="absolute inset-0 bg-linear-to-r from-navy/90 via-navy/50 via-55% to-navy/0 max-lg:via-navy/60 max-lg:via-70% max-sm:from-navy/70 max-sm:via-navy/45 max-sm:via-65%" />
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-navy/60 to-transparent max-sm:h-1/2 max-sm:from-navy/70" />
    </div>
    {on !== undefined && !failed && <button type="button" onClick={() => { want(!on); if (!src) pick(); else sync(); }} aria-label={on ? "Pausar video de fondo" : "Reproducir video de fondo"} title={on ? "Pausar video" : "Reproducir video"}
      className="absolute right-5 top-4 grid size-11 place-items-center rounded-full border border-white/30 bg-navy/35 text-white/85 transition hover:bg-navy/60 hover:text-white sm:bottom-32 sm:top-auto lg:right-[max(1.25rem,calc(50%-36.75rem))]">{on ? <Pause className="size-4.5" /> : <Play className="size-4.5" />}</button>}
  </>;
}
