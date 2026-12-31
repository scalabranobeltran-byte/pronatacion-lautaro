type Opt = { replace?: boolean; keep?: boolean };
let url = "/"; const subs = new Set<() => void>(); let handler: (h: string, o?: Opt) => void = () => {};
export const nav = { current: () => url, commit: (u: string) => { url = u; subs.forEach((f) => f()); }, subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; }, go: (h: string, o?: Opt) => handler(h, o), refresh: () => handler(url, { keep: true }), onGo: (f: typeof handler) => { handler = f; } };
let show: (t: string) => void = () => {}; export const toast = (t: string) => show(t); export const onToast = (f: typeof show) => { show = f; };
