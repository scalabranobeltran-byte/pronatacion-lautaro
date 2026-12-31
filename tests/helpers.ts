import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { readFileSync, existsSync } from "node:fs";
if (existsSync(".env.local")) for (const l of readFileSync(".env.local", "utf8").split("\n")) { const m = l.match(/^(\w+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("Las pruebas solo corren contra Supabase local.");
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", max: 30 });
export const q = async <T = any>(sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows as T[];
/** Cliente directo, como el de un extraño con la clave pública. */
export const raw = () => createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
const VIA = ["create_booking", "submit_contact", "submit_rental", "join_waitlist"];
/** Igual que el sitio: estas funciones pasan por web_call, con la identidad de quien visita. */
function site(c: SupabaseClient): SupabaseClient {
  const rpc = c.rpc.bind(c) as any;
  (c as any).rpc = (fn: string, a: any, o: any) => {
    if (!VIA.includes(fn) && !(fn === "quote_booking" && (a.p.coupon || a.p.gift_card))) return rpc(fn, a, o);
    const p = fn === "join_waitlist" ? { session: a.p_session, name: a.p_name, email: a.p_email, phone: a.p_phone, people: a.p_people } : a.p;
    return c.auth.getClaims().then(({ data }) => service().rpc("web_call", { p_fn: fn, p, p_user: data?.claims.sub ?? null, p_aal: data?.claims.aal ?? null }));
  };
  return c;
}
export const anon = () => site(raw());
export const service = () => createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
export async function as(user: string): Promise<SupabaseClient> {
  const c = anon();
  const { error } = await c.auth.signInWithPassword({ email: `${user}@demo.test`, password: process.env.DEMO_PASSWORD ?? "Demo-2027!" });
  if (error) throw error;
  return c;
}
let n = 0;
export const email = () => `t${Date.now()}-${n++}@prueba.test`;
export const plan = async (code: string) => (await q("select * from plans where code=$1", [code]))[0];
export const person = (over: object = {}) => ({ name: "Persona Prueba", email: email(), phone: `+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}`, people: 1, gear_accepted: true, ...over });
let minute = 0;
/** Sesión aislada de nado libre, en un horario que no choca con la agenda demo. */
export async function makeSession(capacity: number, date = "today_cl() + 20", lanes = [6]) {
  const time = `${21 + Math.floor(minute / 55)}:${String((minute % 55) + 1).padStart(2, "0")}`; minute += 2;
  const end = time.replace(/:(\d+)$/, (_, m) => `:${String(+m + 1).padStart(2, "0")}`);
  const [s] = await q(`insert into sessions(activity_id,date,start_time,end_time,starts_at,ends_at,is_manual) select id, ${date}, $1, $2, now(), now(), true from activities where slug='nado-libre' returning id, date::text, start_time::text`, [time, end]);
  for (const l of lanes) await q("insert into session_lanes(session_id,lane_id,capacity,period) values($1,$2,$3,'empty')", [s.id, l, capacity]);
  return s as { id: string; date: string; start_time: string };
}
export const cleanup = async () => {
  await q("delete from bookings where contact_email like '%@prueba.test'");
  await q("delete from waitlist where email like '%@prueba.test'");
  await q("delete from sessions where is_manual and rental_id is null and start_time >= '21:00'");
};
