/* Base de datos de la vista previa: PostgreSQL en el navegador con las migraciones reales, sus roles y sus políticas RLS. */
import { PGlite } from "@electric-sql/pglite";
import demoSql from "../supabase/demo/demo.sql";
import qrSql from "./qr-ahora.sql";
declare global { interface Window { PN: Record<string, string> } }
const unzip = async (name: string, type: string) => { const b = Uint8Array.from(atob(window.PN[name]), (c) => c.charCodeAt(0)); delete window.PN[name]; return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip")), { headers: { "content-type": type } }); };
export const DEMO = ["superadmin", "admin", "recepcion", "profesor", "cliente", "convenio", "trabajador"];
let db: PGlite; type Fn = { ret: string; set: boolean; ro: boolean; names: string[]; types: string[] }; const fns = new Map<string, Fn>();
export const session: { user: { id: string; email: string } | null } = { user: null };
export const files = new Map<string, string>([["demo/comprobante-demo.jpg", "img/comprobante-demo.jpg"]]);
const watchers = new Set<() => void>(); export const watch = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; }; const changed = () => setTimeout(() => watchers.forEach((f) => f()), 60);
export async function boot(step: (t: string) => void) {
  step("Preparando PostgreSQL"); const [wasm, bundle, dir] = await Promise.all([unzip("wasm", "application/wasm").then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b)), unzip("fs", "application/octet-stream").then((r) => r.blob()), (async () => new Blob([Uint8Array.from(atob(window.PN.dir), (c) => c.charCodeAt(0))], { type: "application/x-gzip" }))()]);
  db = await PGlite.create({ pgliteWasmModule: wasm, initdbWasmModule: new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) /* no se usa: la base ya viene inicializada */, fsBundle: bundle, loadDataDir: dir });
  step("Cargando datos ficticios"); for (const u of DEMO) await db.query("insert into auth.users (email, email_confirmed_at) values ($1, now())", [`${u}@demo.test`]);
  await db.exec(demoSql); await db.exec(qrSql);
  const r = await db.query<{ proname: string } & Fn>(`select p.proname, p.prorettype::regtype::text ret, p.proretset "set", p.provolatile <> 'v' ro, coalesce(p.proargnames, '{}') names, array(select t::regtype::text from unnest(p.proargtypes) with ordinality u(t, o) order by o) types from pg_proc p where p.pronamespace = 'public'::regnamespace`);
  r.rows.forEach((f) => fns.set(f.proname, f));
}
export type Who = "user" | "service";
async function run(who: Who, sql: string, params: unknown[] = []) {
  const role = who === "service" ? "service_role" : session.user ? "authenticated" : "anon", claims = JSON.stringify({ role, sub: who === "user" ? session.user?.id : undefined, email: who === "user" ? session.user?.email : undefined });
  return db.transaction(async (tx) => { await tx.query("select set_config('request.jwt.claims', $1, true), set_config('role', $2, true)", [claims, role]); return (await tx.query<{ r: unknown }>(sql, params)).rows[0]?.r ?? null; });
}
export const superQuery = async <T,>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
type Res = { data: any; count?: number; error: { code?: string; message: string } | null }; // eslint-disable-line @typescript-eslint/no-explicit-any
const wrap = async (f: () => Promise<unknown>): Promise<Res> => { try { return { data: await f(), error: null }; } catch (e) { const x = e as { code?: string; message: string }; return { data: null, error: { code: x.code, message: x.message } }; } };
const id = (s: string) => `"${s.replace(/"/g, "")}"`, lit = (v: unknown) => v === null ? "null" : `'${(typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;
export function rpc(who: Who, name: string, args: Record<string, unknown> = {}) {
  return wrap(async () => {
    const f = fns.get(name); if (!f) throw { message: `No existe ${name}` }; const params: unknown[] = [], parts: string[] = [];
    for (const [k, v] of Object.entries(args)) { if (v === undefined) continue; const t = f.types[f.names.indexOf(k)]; params.push(v === null ? null : typeof v === "object" ? JSON.stringify(v) : String(v)); const n = `$${params.length}::text`; parts.push(`${id(k)} => ${t.endsWith("[]") && v !== null ? `array(select jsonb_array_elements_text(${n}::jsonb))::${t}` : `${n}::${t}`}`); }
    const call = `public.${id(name)}(${parts.join(", ")})`; const r = f.ret === "void" ? (await run(who, `select null r from ${call}`, params), null) : f.set ? await run(who, `select coalesce(json_agg(t), '[]') r from ${call} t`, params) : await run(who, `select to_json(${call}) r`, params); if (!f.ro) changed(); return r;
  });
}
/** Constructor mínimo compatible con las consultas de PostgREST que usa la aplicación. */
export class Query implements PromiseLike<Res> {
  private op: "select" | "insert" | "update" | "delete" = "select"; private cols = "*"; private ret = false; private w: string[] = []; private o: string[] = []; private n = ""; private one: "" | "maybe" | "single" = ""; private body: Record<string, unknown>[] = []; private counting = false;
  constructor(private who: Who, private table: string) {}
  select(c = "*", o?: { count?: "exact"; head?: boolean }) { this.cols = c; this.counting = !!o?.count; if (this.op !== "select") this.ret = true; return this; }
  insert(b: object | object[]) { this.op = "insert"; this.body = [b].flat() as Record<string, unknown>[]; return this; } update(b: object) { this.op = "update"; this.body = [b as Record<string, unknown>]; return this; } delete() { this.op = "delete"; return this; }
  private c(k: string, op: string, v: unknown) { this.w.push(`t.${id(k)} ${op} ${lit(v)}`); return this; }
  eq(k: string, v: unknown) { return this.c(k, "=", v); } gte(k: string, v: unknown) { return this.c(k, ">=", v); } lte(k: string, v: unknown) { return this.c(k, "<=", v); }
  in(k: string, v: unknown[]) { this.w.push(v.length ? `t.${id(k)} in (${v.map(lit).join(",")})` : "false"); return this; } not(k: string, _op: string, _v: null) { this.w.push(`t.${id(k)} is not null`); return this; }
  order(k: string, x?: { ascending?: boolean }) { this.o.push(`t.${id(k)} ${x?.ascending === false ? "desc nulls first" : "asc"}`); return this; } limit(n: number) { this.n = ` limit ${+n}`; return this; } range(a: number, b: number) { this.n = ` limit ${b - a + 1} offset ${+a}`; return this; } maybeSingle() { this.one = "maybe"; return this; } single() { this.one = "single"; return this; }
  private async count() { return (await run(this.who, `select count(*)::int r from public.${id(this.table)} t${this.w.length ? ` where ${this.w.join(" and ")}` : ""}`)) as number; }
  private async exec() {
    const t = `public.${id(this.table)}`, where = this.w.length ? ` where ${this.w.join(" and ")}` : "", cols = this.cols === "*" ? "t.*" : this.cols.split(",").map((c) => `t.${id(c.trim())}`).join(", "); let sql: string; const params: unknown[] = [];
    if (this.op === "select") sql = `select coalesce(json_agg(q), '[]') r from (select ${cols} from ${t} t${where}${this.o.length ? " order by " + this.o.join(", ") : ""}${this.n}) q`;
    else { const keys = [...new Set(this.body.flatMap((b) => Object.keys(b)))].map(id).join(", "); if (this.op !== "delete") params.push(JSON.stringify(this.op === "update" ? this.body[0] : this.body));
      const dml = this.op === "insert" ? `insert into ${t} as t (${keys}) select ${keys} from json_populate_recordset(null::${t}, $1::json)` : this.op === "update" ? `update ${t} t set ${Object.keys(this.body[0]).map((k) => `${id(k)} = b.${id(k)}`).join(", ")} from json_populate_record(null::${t}, $1::json) b${where}` : `delete from ${t} t${where}`;
      if (!this.ret) { await run(this.who, dml, params); changed(); return null; } sql = `with q as (${dml} returning ${cols}) select coalesce(json_agg(q), '[]') r from q`; }
    const rows = (await run(this.who, sql, params)) as unknown[]; if (this.op !== "select") changed(); if (this.one === "single" && rows.length !== 1) throw { code: "PGRST116", message: "Se esperaba un registro" }; return this.one ? rows[0] ?? null : rows;
  }
  then<A, B>(ok?: ((v: Res) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null) { return wrap(() => this.exec()).then(async (r) => this.counting && !r.error ? { ...r, count: await this.count() } : r).then(ok, ko); }
}
