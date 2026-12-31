import { files, Query, rpc, session, watch, type Who } from "../db";
const off = { data: { session: null, user: null }, error: { message: "Disponible en la plataforma conectada" } };
const make = (who: Who) => ({
  from: (t: string) => new Query(who, t), rpc: (n: string, a?: Record<string, unknown>) => rpc(who, n, a),
  auth: { getClaims: async () => ({ data: session.user ? { claims: { sub: session.user.id, aal: "aal1" } } : null, error: null }), getUser: async () => ({ data: { user: session.user }, error: null }), signOut: async () => { session.user = null; return { error: null }; }, signInWithPassword: async () => off, signUp: async () => off, resetPasswordForEmail: async () => off, updateUser: async () => off },
  storage: { from: () => ({ upload: async (p: string, b: Uint8Array<ArrayBuffer>, o: { contentType: string }) => { files.set(p, URL.createObjectURL(new Blob([b], { type: o.contentType }))); return { error: null }; }, remove: async (p: string[]) => { p.forEach((x) => files.delete(x)); return { error: null }; }, createSignedUrl: async (p: string) => files.has(p) ? { data: { signedUrl: files.get(p)! }, error: null } : { data: null, error: { message: "No existe" } } }) },
  channel: () => { let stop = () => {}; const ch = { on: (_a: unknown, _b: unknown, f: () => void) => { stop = watch(f); return ch; }, subscribe: () => ch, stop: () => stop() }; return ch; }, removeChannel: (c: { stop: () => void }) => c.stop(),
});
export const createClient = () => make("user"); export const createAdmin = () => make("service");
