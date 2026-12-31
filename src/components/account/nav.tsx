"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
export function AccountNav({ org }: { org: boolean }) {
  const p = usePathname(); const items = [["/mi-cuenta", "Resumen"], ["/mi-cuenta/reservas", "Reservas"], ["/mi-cuenta/familia", "Mi familia"], ["/mi-cuenta/pagos", "Pagos"], ["/mi-cuenta/perfil", "Mis datos"], ...(org ? [["/mi-cuenta/organizacion", "Mi organización"]] : [])];
  return <nav aria-label="Mi cuenta" className="no-bar -mb-px flex gap-6 overflow-x-auto">{items.map(([h, l]) => { const on = h === "/mi-cuenta" ? p === h : p.startsWith(h); return <Link key={h} href={h} aria-current={on ? "page" : undefined} className={cn("shrink-0 border-b-[3px] border-transparent py-3.5 text-[15px] font-bold text-white/70 hover:text-white", on && "border-aqua text-white")}>{l}</Link>; })}</nav>;
}
