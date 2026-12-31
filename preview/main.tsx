import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ChevronRight, QrCode, RotateCcw } from "lucide-react";
import { Card } from "@/components/ui";
import routes, { NotFoundPage } from "virtual:routes";
import { boot, rpc, session, superQuery } from "./db";
import { nav, onToast, toast } from "./nav";
import { NotFound, Redirect } from "./shims/next";
const ROLES: [string, string, string, string][] = [["", "Visitante", "Reserva sin cuenta", "/"], ["cliente", "Clienta", "Plan activo, familia y QR", "/mi-cuenta"], ["trabajador", "Trabajador con convenio", "Tarifas preferenciales y planilla", "/planes"], ["convenio", "Encargado de convenio", "Valida trabajadores y revisa reportes", "/mi-cuenta/organizacion"], ["recepcion", "Recepción", "Reservas, asistencia y QR", "/admin/asistencia"], ["profesor", "Profesor", "Sus clases y asistencia", "/admin/asistencia"], ["admin", "Administración", "Pagos, carriles y reportes", "/admin"], ["superadmin", "Superadministración", "Todo, incluidos roles y permisos", "/admin"]];
// El sitio pide /videos/…; aquí el archivo viene junto a la página y se entrega completo, porque Safari exige descargas por rangos y este visor no las asegura.
const setAttr = Element.prototype.setAttribute, videos = new Map<string, Promise<string>>();
HTMLVideoElement.prototype.setAttribute = function (n: string, v: string) {
  if (n !== "src" || !String(v).startsWith("/videos/")) return setAttr.call(this, n, v);
  if (!videos.has(v)) videos.set(v, fetch(v.slice(1)).then(async (r) => { if (!r.ok) throw r.status; return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: "video/mp4" })); }));
  videos.get(v)!.then((u) => { const go = !this.paused; setAttr.call(this, "src", u); if (go) this.play().catch(() => {}); }, () => this.dispatchEvent(new Event("error")));
};
async function enter(role: string) { const [u] = role ? await superQuery<{ id: string; email: string }>("select id, email from auth.users where email = $1", [`${role}@demo.test`]) : [null]; session.user = u ?? null; nav.go(ROLES.find((r) => r[0] === role)![3]); }
/** Reemplaza el ingreso con contraseña: la vista previa no pide ni guarda credenciales. */
const Access = () => <><h1 className="display text-4xl">Elige con quién entrar</h1><p className="mb-6 mt-2 text-soft">En la plataforma cada persona ingresa con su correo y contraseña. Aquí basta con elegir un perfil ficticio.</p><Card className="divide-y">{ROLES.slice(1).map(([k, n, d]) => <button key={k} onClick={() => enter(k)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-mist"><span className="flex-1"><strong className="block text-navy">{n}</strong><span className="text-sm text-soft">{d}</span></span><ChevronRight className="text-sport" /></button>)}</Card></>;
const ACCESS = new Set(["/ingresar", "/registro", "/recuperar", "/restablecer"]);
async function build(u: URL): Promise<ReactElement> {
  for (const r of routes) {
    const m = r.re.exec(u.pathname); if (!m) continue; const params = Promise.resolve(Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]))), searchParams = Promise.resolve(Object.fromEntries(u.searchParams));
    try { let el: ReactNode = <Fragment key={u.pathname}>{ACCESS.has(u.pathname) ? <Access /> : await r.page({ params, searchParams })}</Fragment>; for (const L of r.layouts) el = await L({ children: el, params }); return el as ReactElement; } catch (e) { if (e instanceof NotFound) break; throw e; }
  }
  return <NotFoundPage />;
}
async function sample(kind: "ok" | "no") {
  const [t] = await superQuery<{ token: string }>(kind === "ok" ? "select t.token from tickets t join bookings b on b.id = t.booking_id where b.participant_name = 'Ingreso Demo' limit 1" : "select t.token from tickets t join bookings b on b.id = t.booking_id where b.period_start > today_cl() + 1 and b.status = 'confirmada' limit 1");
  const i = document.querySelector<HTMLInputElement>('input[placeholder="Pega el contenido del QR"]'); if (!i) { document.querySelector<HTMLElement>('[role=tab]')?.click(); return; } Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, t.token); i.dispatchEvent(new Event("input", { bubbles: true })); setTimeout(() => i.form!.requestSubmit(), 60);
}
function App() {
  const [view, setView] = useState<ReactElement | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [path, setPath] = useState("/"); const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let seq = 0; const y = new Map<string, number>(); let t: ReturnType<typeof setTimeout>; onToast((m) => { setMsg(m); clearTimeout(t); t = setTimeout(() => setMsg(""), 5000); });
    const top = (n: number) => box.current?.scrollTo({ top: n, behavior: "instant" }); window.scrollTo = ((a: ScrollToOptions | number, b?: number) => top(typeof a === "number" ? b ?? 0 : a.top ?? 0)) as typeof window.scrollTo;
    const go = async (h: string, o: { replace?: boolean; keep?: boolean; pop?: boolean } = {}) => {
      const cur = new URL(nav.current(), "http://x"), u = new URL(h, "http://x" + cur.pathname + cur.search), n = ++seq; if (!o.keep && !o.pop && u.hash && u.pathname === cur.pathname) { document.getElementById(u.hash.slice(1))?.scrollIntoView(); return; }
      if (!o.keep) { setBusy(true); y.set(nav.current(), box.current?.scrollTop ?? 0); } let el: ReactElement;
      try { el = await build(u); } catch (e) { if (e instanceof Redirect) { if (n === seq) go(e.to, { replace: true }); return; } console.error(e); el = <p className="p-20 text-center">No pudimos abrir esta pantalla. <a className="font-bold text-sport underline" href="/">Volver al inicio</a></p>; }
      if (n !== seq) return; const next = u.pathname + u.search; if (!o.keep && !o.pop) try { history[o.replace ? "replaceState" : "pushState"]({ next }, ""); } catch { /* sin historial */ }
      nav.commit(next); setPath(u.pathname); setView(el); setBusy(false); if (!o.keep) setTimeout(() => { if (u.hash) document.getElementById(u.hash.slice(1))?.scrollIntoView(); else top(o.pop ? y.get(next) ?? 0 : 0); }, 30);
    };
    nav.onGo(go); addEventListener("popstate", (e) => go((e.state as { next?: string } | null)?.next ?? "/", { pop: true }));
    document.addEventListener("click", (e) => { const a = (e.target as Element).closest?.("a"); const h = a?.getAttribute("href"); if (!a || !h || e.defaultPrevented || !/^[/#]/.test(h)) return; e.preventDefault(); if (h.endsWith(".ics")) { toast("Esta vista previa no descarga archivos. En el sitio, aquí baja el evento con la fecha, el horario y la dirección."); return; } if (h[0] === "#") { const el = document.getElementById(h.slice(1)); el?.scrollIntoView(); el?.focus?.(); } else go(h); });
    document.addEventListener("submit", (e) => { if (e.defaultPrevented) return; e.preventDefault(); go(`?${new URLSearchParams(new FormData(e.target as HTMLFormElement) as unknown as Record<string, string>)}`); });
    try { history.replaceState({ next: "/" }, ""); } catch { /* sin historial */ } go("/", { replace: true }); const x = setInterval(() => rpc("service", "expire_holds"), 60000); return () => clearInterval(x);
  }, []);
  const role = session.user?.email.split("@")[0] ?? "";
  return <div className="flex h-dvh flex-col overflow-hidden bg-navy"><div className="z-10 flex min-h-12 shrink-0 items-center gap-3 bg-[#FFD84A] px-3 text-[13px] leading-tight text-[#231B00] sm:px-5"><p className="min-w-0 flex-1"><strong><span className="hidden sm:inline">Vista previa con datos ficticios.</span><span className="sm:hidden">Datos ficticios.</span></strong> <span className="hidden sm:inline">No está conectada a una base de datos real ni recibe pagos. Se reinicia al recargar.</span><span className="sm:hidden">Sin pagos reales.</span></p><label className="flex shrink-0 items-center gap-2 font-bold"><span className="hidden sm:inline">Ver como</span><select id="perfil" aria-label="Ver como" value={role} onChange={(e) => enter(e.target.value)} className="h-9 max-w-44 rounded-lg border border-[#8A6D00] bg-white px-2 text-[13px] font-bold">{ROLES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label><button className="grid size-9 place-items-center rounded-lg hover:bg-black/10" aria-label="Reiniciar la demostración" title="Reiniciar la demostración" onClick={() => location.reload()}><RotateCcw className="size-4" /></button></div>
    {path === "/admin/asistencia" && session.user && <div className="z-10 flex shrink-0 flex-wrap items-center gap-2 border-t border-[#E0B800] bg-[#FFD84A] px-3 py-2 text-[13px] text-[#231B00] sm:px-5"><QrCode className="hidden size-5 sm:block" /><span className="basis-full sm:flex-1 sm:basis-auto"><strong>La cámara está bloqueada en esta vista previa.</strong> Simula un escaneo:</span><button className="h-10 rounded-lg bg-navy px-3 font-bold text-white" onClick={() => sample("ok")}>QR válido ahora</button><button className="h-10 rounded-lg bg-white px-3 font-bold" onClick={() => sample("no")}>QR de otro día</button></div>}
    <div className="relative min-h-0 flex-1 bg-white [transform:translateZ(0)]"><div ref={box} className="absolute inset-0 overflow-y-auto overflow-x-hidden">{view}</div>{busy && <div className="absolute inset-x-0 top-0 z-[60] h-1 overflow-hidden bg-aqua/30"><div className="h-full w-1/3 animate-pulse bg-aqua" /></div>}
      {msg && <div role="status" className="absolute inset-x-4 top-4 z-[70] mx-auto max-w-md rounded-xl bg-navy p-4 text-center text-sm font-semibold text-white shadow-lift">{msg}</div>}</div></div>;
}
const st = document.getElementById("estado")!; const root = document.getElementById("app")!;
boot((t) => { st.textContent = t; }).then(() => { document.getElementById("carga")!.remove(); createRoot(root).render(<App />); }).catch((e) => { console.error(e); st.textContent = "Este navegador no pudo iniciar la demostración. Prueba con una versión reciente de Chrome, Safari, Edge o Firefox."; });
