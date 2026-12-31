"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarCheck2, ChevronRight, CircleUserRound, Home, Mail, MapPin, Menu, Sun, Waves, X, Handshake } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";
import { fullAddress, igLink, phoneLabel, waLink, type Contact } from "@/lib/contact";
import { InstagramIcon, WhatsAppIcon } from "./icons";

const NAV = [["/actividades", "Actividades"], ["/planes", "Planes y valores"], ["/convenios", "Convenios"], ["/instalaciones", "Instalaciones"], ["/como-llegar", "Cómo llegar"], ["/preguntas-frecuentes", "Preguntas"], ["/contacto", "Contacto"]] as const;

const SEASON = "/cursos-de-verano";

export const Logo = ({ className }: { className?: string }) => <Image src="/img/logo.png" alt="Pronatación, Pioneros de Lautaro" width={450} height={167} priority className={cn("h-12 w-auto", className)} />;

export function Header({ user, staff, contact, season }: { user: boolean; staff: boolean; contact: Contact; season: string | null }) {
  const path = usePathname(); const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const account = staff ? { href: "/admin", label: "Panel" } : user ? { href: "/mi-cuenta", label: "Mi cuenta" } : { href: "/ingresar", label: "Ingresar" };
  return (
    <header className="sticky top-0 z-50 bg-navy text-white">
      <div className={cn("wrap flex h-[4.5rem] items-center gap-2 sm:gap-3", season && "xl:max-w-[83rem]!")}>
        <Link href="/" className="mr-auto shrink-0" aria-label="Inicio"><Logo className="max-[379px]:h-10" /></Link>
        <nav aria-label="Principal" className="hidden items-center xl:flex">
          {season && <SeasonLink name={season} on={path.startsWith(SEASON)} className="mr-1.5" />}
          {NAV.map(([h, l]) => <Link key={h} href={h} aria-current={path.startsWith(h) ? "page" : undefined} className={cn("rounded-lg px-2.5 py-2.5 text-[14.5px] font-semibold text-white/80 whitespace-nowrap max-[1379px]:text-[14px] transition hover:text-white", path.startsWith(h) && "text-white underline decoration-aqua decoration-2 underline-offset-8")}>{l}</Link>)}
        </nav>
        {season && <SeasonLink name={season} on={path.startsWith(SEASON)} className="hidden md:flex xl:hidden" />}
        <Link href={account.href} aria-label={account.label} className="hidden h-11 items-center gap-2 px-3 text-[14.5px] font-semibold text-white/85 hover:text-white sm:flex"><CircleUserRound className="size-5" /><span className="xl:max-[1379px]:hidden">{account.label}</span></Link>
        <a href={waLink(contact)} target="_blank" rel="noopener" aria-label={`Escribir por WhatsApp al ${phoneLabel(contact)}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#1FAF57] text-white lg:hidden"><WhatsAppIcon className="size-6" /></a>
        <Button asChild variant="aqua" className="h-11 px-4 max-[359px]:hidden sm:px-5"><Link href="/reservar"><span>Reservar<span className="hidden sm:inline"> ahora</span></span></Link></Button>
        <button className="grid size-11 place-items-center rounded-xl hover:bg-white/10 xl:hidden" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? "Cerrar menú" : "Abrir menú"}>{open ? <X /> : <Menu />}</button>
      </div>
      {open && <nav aria-label="Menú móvil" className="rise absolute inset-x-0 top-full border-t border-white/10 bg-navy px-5 pb-8 pt-2 shadow-lift xl:hidden">
        {season && <Link href={SEASON} className="my-3 flex items-center gap-3 rounded-2xl bg-sun px-4 py-3.5 text-lg font-extrabold text-navy"><Sun className="size-6" />{season}<span className="ml-auto text-sm font-bold">Cursos</span><ChevronRight className="size-5" /></Link>}
        {[...NAV, [account.href, account.label] as const].map(([h, l]) => <Link key={h} href={h} className="block border-b border-white/10 py-4 text-lg font-bold">{l}</Link>)}
      </nav>}
    </header>
  );
}

/** Etiqueta destacada del menú: aparece solo mientras la temporada está activa. */
const SeasonLink = ({ name, on, className }: { name: string; on: boolean; className?: string }) => <Link href={SEASON} aria-current={on ? "page" : undefined} className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-full bg-sun px-3 py-1.5 text-[13.5px] font-extrabold text-navy transition hover:bg-[#FFD65C]", on && "ring-2 ring-white", className)}><Sun className="size-4" strokeWidth={2.6} />{name}</Link>;

export function BottomNav({ user }: { user: boolean }) {
  const path = usePathname();
  if (path.startsWith("/reservar") || path.startsWith("/reserva/")) return null; // el flujo de reserva usa su propia barra
  const items = [["/", "Inicio", Home], ["/actividades", "Actividades", Waves], ["/reservar", "Reservar", CalendarCheck2], ["/convenios", "Convenios", Handshake], [user ? "/mi-cuenta" : "/ingresar", "Mi cuenta", CircleUserRound]] as const;
  return (
    <nav aria-label="Navegación rápida" className="fixed inset-x-0 bottom-0 z-50 border-t bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {items.map(([h, l, I]) => {
          const on = h === "/" ? path === "/" : path.startsWith(h), main = h === "/reservar";
          return <li key={l}><Link href={h} aria-current={on ? "page" : undefined} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-bold", on ? "text-sport" : "text-soft", main && "text-navy")}>
            {main ? <span className="-mt-7 grid size-13 place-items-center rounded-2xl bg-aqua text-navy shadow-[0_10px_22px_-6px_rgb(0_180_216/.9)]"><I className="size-6" /></span> : <I className="size-[22px]" strokeWidth={on ? 2.4 : 1.9} />}{l}</Link></li>;
        })}
      </ul>
    </nav>
  );
}

/** Botón flotante, solo en pantallas grandes: en celular WhatsApp está en la barra superior, donde no tapa contenido. */
export function WhatsAppFab({ contact }: { contact: Contact }) {
  const path = usePathname();
  const flow = path.startsWith("/reservar") || path.startsWith("/reserva/");
  return <a href={waLink(contact)} target="_blank" rel="noopener" aria-label={`Escribir por WhatsApp al ${phoneLabel(contact)}`} data-fab className={cn("fixed bottom-6 right-4 z-40 grid size-14 place-items-center rounded-full bg-[#1FAF57] text-white shadow-lift transition hover:scale-105", flow ? "max-[1400px]:hidden" : "max-lg:hidden")}><WhatsAppIcon className="size-7" /></a>;
}

export function Footer({ contact, season }: { contact: Contact; season: string | null }) {
  return (
    <footer data-pie className="bg-navy pb-28 pt-16 text-white lg:pb-10">
      <div className="wrap grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div><Logo className="h-20" /><p className="mt-5 max-w-sm text-white/70">El primer centro de natación de Lautaro. Un espacio para aprender, superarte y sentirte parte.</p></div>
        <div><h2 className="mb-3 text-base font-bold text-white">Explora</h2><ul className="space-y-2.5 text-white/75">{season && <li><Link className="hover:text-white" href={SEASON}>Cursos de {season.toLowerCase()}</Link></li>}{NAV.map(([h, l]) => <li key={h}><Link className="hover:text-white" href={h}>{l}</Link></li>)}<li><Link className="hover:text-white" href="/arriendo">Arriendo de carriles</Link></li></ul></div>
        <div><h2 className="mb-3 text-base font-bold text-white">Contacto</h2><ul className="space-y-3 text-white/75">
          <li><Link href="/como-llegar" className="flex gap-3 hover:text-white"><MapPin className="size-5 shrink-0 text-aqua" />{fullAddress(contact)}</Link></li>
          <li><a href={waLink(contact)} className="flex gap-3 hover:text-white"><WhatsAppIcon className="size-5 shrink-0 text-aqua" />{phoneLabel(contact)}</a></li>
          <li><a href={igLink(contact)} className="flex gap-3 hover:text-white"><InstagramIcon className="size-5 shrink-0 text-aqua" />@{contact.instagram}</a></li>
          <li><Link href="/contacto" className="flex gap-3 hover:text-white"><Mail className="size-5 shrink-0 text-aqua" />Escríbenos</Link></li></ul></div>
      </div>
      <div className="wrap mt-12 border-t border-white/15 pt-6 text-sm text-white/55">© {new Date().getFullYear()} Pronatación – Pioneros Lautaro · {contact.region}</div>
    </footer>
  );
}
