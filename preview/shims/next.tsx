/* Equivalentes mínimos de next/link, next/image, next/navigation, next/cache, next/headers y next/server. */
import { useSyncExternalStore, type ComponentProps, type CSSProperties } from "react";
import { nav } from "../nav";
export class Redirect extends Error { constructor(public to: string) { super("redirect"); } } export class NotFound extends Error {}
export const redirect = (to: string): never => { throw new Redirect(to); }; export const notFound = (): never => { throw new NotFound(); };
export const revalidatePath = () => setTimeout(() => nav.refresh(), 0); export const after = (f: () => unknown) => { setTimeout(f, 0); }; export const cookies = async () => ({ getAll: () => [], set: () => {} });
const url = () => useSyncExternalStore(nav.subscribe, nav.current); // eslint-disable-line react-hooks/rules-of-hooks
export const usePathname = () => new URL(url(), "http://x").pathname; export const useSearchParams = () => new URL(url(), "http://x").searchParams;
const router = { push: (h: string) => nav.go(h), replace: (h: string) => nav.go(h, { replace: true }), refresh: () => nav.refresh(), back: () => history.back(), prefetch: () => {} }; export const useRouter = () => router;
export function Link({ href, prefetch: _p, replace: _r, scroll: _s, ...p }: ComponentProps<"a"> & { href: string; prefetch?: boolean; replace?: boolean; scroll?: boolean }) { return <a href={href} {...p} />; } // los clics internos los atiende main.tsx
export default Link;
export function Image({ src, fill, priority, sizes: _z, quality: _q, unoptimized: _u, placeholder: _h, style, alt, ...p }: Omit<ComponentProps<"img">, "src"> & { src: string; fill?: boolean; priority?: boolean; quality?: number; unoptimized?: boolean; placeholder?: string }) {
  const f: CSSProperties = fill ? { position: "absolute", inset: 0, width: "100%", height: "100%" } : {}; return <img src={src.replace(/^\/img/, "img")} alt={alt} loading={priority ? "eager" : "lazy"} decoding="async" style={{ ...f, ...style }} {...p} />; // eslint-disable-line @next/next/no-img-element
}

export const headers = async () => new Headers();
