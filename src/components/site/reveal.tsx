"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
/** Aparición suave al desplazarse. El contenido nace visible: solo se oculta si está bajo la pantalla y el navegador puede volver a mostrarlo. */
export function Reveal({ className, delay = 0, children }: { className?: string; delay?: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [state, setState] = useState<"" | "wait" | "in">("");
  useEffect(() => {
    const el = ref.current; if (!el || !("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches || el.getBoundingClientRect().top < innerHeight) return;
    setState("wait"); const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setState("in"); io.disconnect(); } }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(el); return () => io.disconnect();
  }, []);
  return <div ref={ref} className={cn(state === "wait" && "reveal-wait", state === "in" && "reveal-in", className)} style={state === "in" && delay ? { transitionDelay: `${delay}ms` } : undefined}>{children}</div>;
}
