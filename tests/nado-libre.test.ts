import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, as, plan, pool, q, service } from "./helpers";

/* Sesiones propias de madrugada (04:00–06:20), para no chocar con la agenda ni con los demás archivos de prueba. */
let one: any, two: any, promo: any, uid = "", me: SupabaseClient, n = 0;
const D = (d: number) => q("select (today_cl() + $1::int)::text d", [d]).then((r) => r[0].d as string);
const mail = () => `n${Date.now()}-${n++}@nado.test`;
const who = (over: object = {}) => ({ name: "Persona Nado", email: mail(), phone: `+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}`, people: 1, gear_accepted: true, ...over });
async function session(day: number, start: string, end: string, capacity: number | null, lanes = [6], activity = "nado-libre") {
  const [s] = await q(`insert into sessions(activity_id,date,start_time,end_time,starts_at,ends_at,is_manual) select id, today_cl() + $1::int, $2, $3, now(), now(), true from activities where slug=$4 returning id, date::text, start_time::text`, [day, start, end, activity]);
  if (capacity !== null) for (const l of lanes) await q("insert into session_lanes(session_id,lane_id,capacity,period) values($1,$2,$3,'empty')", [s.id, l, capacity]);
  return s as { id: string; date: string; start_time: string };
}
const book = (p: any, s: any, over: object = {}, c: SupabaseClient = anon()) => c.rpc("create_booking", { p: { plan_id: p.id, date: s.date, time: s.start_time, ...who(over) } });
const slot = async (s: any) => ((await anon().rpc("swim_availability", { p_from: s.date, p_to: s.date })).data as any[]).find((x) => x.session_id === s.id);
const wipe = async () => {
  // También las que dejan los recorridos del navegador en estos horarios de prueba.
  await q("delete from bookings where contact_email like '%@nado.test' or (contact_email like '%@prueba.test' and id in (select booking_id from booking_sessions bs join sessions s on s.id = bs.session_id where s.is_manual and s.start_time < '06:25'))");
  await q("delete from sessions where is_manual and rental_id is null and start_time < '06:25'");
  await q("delete from auth.users where email like '%@nado.test'");
  await q("update promotions set active=false, starts_on=null, ends_on=null, max_uses=null, max_uses_per_customer=null, max_free_people=null, plan_ids=(select array_agg(id) from plans where code in ('NL-1H','NL-2H')) where key='nado-4x5'");
};
beforeAll(async () => {
  await wipe(); one = await plan("NL-1H"); two = await plan("NL-2H"); [promo] = await q("select * from promotions where key='nado-4x5'");
  const e = mail(); const { data, error } = await service().auth.admin.createUser({ email: e, password: "Demo-2027!", email_confirm: true, user_metadata: { full_name: "Nadadora Plan" } }); if (error) throw error; uid = data.user.id;
  me = anon(); const l = await me.auth.signInWithPassword({ email: e, password: "Demo-2027!" }); if (l.error) throw l.error;
});
afterAll(async () => { await wipe(); await q("update promotions set active=true where key='nado-4x5'"); await pool.end(); });

describe("cupos de 1 y 2 horas", () => {
  it("dos horas son dos bloques seguidos de la agenda publicada", async () => {
    const [d] = await q("select (date_trunc('week', today_cl() + 12))::date::text d");
    expect((await anon().rpc("quote_booking", { p: { plan_id: two.id, date: d.d, time: "14:40" } })).data.sessions.map((x: any) => x.start)).toEqual(["14:40", "15:50"]);
  });
  it("dos horas toma el menor cupo de los dos bloques seguidos", async () => {
    const a = await session(40, "05:00", "05:30", 6), b = await session(40, "05:40", "06:10", 2);
    expect(await slot(a)).toMatchObject({ remaining: 6, state: "disponible", second_id: b.id, second_end: "06:10:00", remaining_2: 2, state_2: "ultimos" });
    expect(await slot(b)).toMatchObject({ remaining: 2, state: "ultimos", state_2: "sin_bloque" });
  });
  it("si se llena el segundo bloque, 2 horas queda completo y 1 hora sigue disponible", async () => {
    const a = await session(24, "05:00", "05:30", 5), b = await session(24, "05:40", "06:10", 1);
    expect((await book(one, b)).error).toBeNull();
    expect(await slot(a)).toMatchObject({ remaining: 5, state: "disponible", remaining_2: 0, state_2: "agotado" });
    expect((await book(two, a)).error?.message).toMatch(/Sin cupos/);
    expect((await book(one, a)).error).toBeNull();
  });
  it("una reserva de 2 horas ocupa ambos bloques; si falla el segundo no toma el primero", async () => {
    const a = await session(25, "05:00", "05:30", 4), b = await session(25, "05:40", "06:10", 3);
    expect((await book(two, a, { people: 3 })).error).toBeNull();
    expect((await slot(a)).remaining).toBe(1); expect((await slot(b)).remaining).toBe(0);
    expect((await book(two, a)).error?.message).toMatch(/Sin cupos/); expect((await slot(a)).remaining).toBe(1);
  });
  it("20 reservas simultáneas de 2 horas nunca pasan la capacidad de ningún bloque", async () => {
    const a = await session(26, "05:00", "05:30", 9), b = await session(26, "05:40", "06:10", 4);
    const r = await Promise.all(Array.from({ length: 20 }, () => book(two, a)));
    expect(r.filter((x) => !x.error)).toHaveLength(4); expect((await slot(a)).remaining).toBe(5); expect((await slot(b)).remaining).toBe(0);
  });
  it("los carriles usados por otra actividad no suman cupos", async () => {
    const other = await session(27, "05:00", "06:00", 3, [5], "agua-yoga"); expect(other.id).toBeTruthy();
    const a = await session(27, "05:00", "05:30", 4, [6]);
    await expect(q("insert into session_lanes(session_id,lane_id,capacity,period) values($1,5,4,'empty')", [a.id])).rejects.toThrow();
    expect((await slot(a)).remaining).toBe(4);
    await q("update session_lanes set active=false where session_id=$1 and lane_id=6", [a.id]); expect((await slot(a)).remaining).toBe(0);
  });
  it("sin intervalo definido entre bloques, las 2 horas no se ofrecen en línea", async () => {
    const a = await session(30, "05:00", "05:30", 5); await session(30, "05:40", "06:10", 5);
    await q("update settings set value=null where key='double_block_max_gap_minutes'");
    try { expect(await slot(a)).toMatchObject({ state: "disponible", state_2: "sin_habilitar" }); expect((await book(two, a)).error?.message).toMatch(/2 horas/); expect((await book(one, a)).error).toBeNull(); }
    finally { await q("update settings set value='10' where key='double_block_max_gap_minutes'"); }
  });
  it("horario iniciado, bloqueado o sin cupos configurados no se puede reservar", async () => {
    const past = await session(28, "05:00", "05:30", 5); await q("update sessions set status='bloqueada' where id=$1", [past.id]);
    expect(await slot(past)).toMatchObject({ state: "cerrado", state_2: "cerrado" }); expect((await book(one, past)).error).not.toBeNull();
    const none = await session(29, "05:00", "05:30", null); expect((await slot(none)).state).toBe("sin_configurar");
    const started = (await q("select id, date::text, start_time::text from sessions where activity_id=(select id from activities where slug='nado-libre') and date=today_cl() and starts_at <= now() limit 1"))[0];
    if (started) { expect((await slot(started)).state).toBe("cerrado"); expect((await book(one, started)).error?.message).toMatch(/ya comenzó/); }
  });
});

describe("promoción pagan 4 y la quinta gratis", () => {
  const quote = (p: any, s: any, people: number, email?: string) => anon().rpc("quote_booking", { p: { plan_id: p.id, date: s.date, time: s.start_time, people, email } }).then((r) => r.data as any);
  const info = async () => (await anon().rpc("group_promos", { p_activity: one.activity_id })).data as any[];
  it("desactivada no descuenta ni se anuncia; una visita no puede activarla", async () => {
    const s = await session(22, "05:00", "05:30", 20);
    expect((await quote(one, s, 5)).total).toBe(25000); expect(await info()).toHaveLength(0);
    await anon().from("promotions").update({ active: true }).eq("id", promo.id); await me.from("promotions").update({ active: true }).eq("id", promo.id);
    expect((await q("select active from promotions where id=$1", [promo.id]))[0].active).toBe(false);
    const rec = await as("recepcion"); await rec.from("promotions").update({ active: true }).eq("id", promo.id);
    expect((await q("select active from promotions where id=$1", [promo.id]))[0].active).toBe(false);
  });
  it("activa: 5 personas en 1 hora pagan $20.000 y ocupan 5 cupos", async () => {
    const s = await session(22, "05:40", "06:10", 7); const adm = await as("admin");
    expect((await adm.from("promotions").update({ active: true }).eq("id", promo.id).select("id")).data).toHaveLength(1);
    expect(await info()).toEqual([expect.objectContaining({ group_size: 5, name: expect.stringContaining("Pagan 4") })]);
    expect(await quote(one, s, 4)).toMatchObject({ subtotal: 20000, discounts: [], total: 20000 });
    expect(await quote(one, s, 5)).toMatchObject({ subtotal: 25000, discounts: [expect.objectContaining({ amount: 5000 })], total: 20000 });
    const r = await book(one, s, { people: 5, total: 1, discount: 99999 }); expect(r.error).toBeNull(); // un total enviado por el cliente se ignora
    expect((await q("select subtotal, discount, total, people from bookings where id=$1", [r.data.id]))[0]).toEqual({ subtotal: 25000, discount: 5000, total: 20000, people: 5 });
    expect((await slot(s)).remaining).toBe(2);
  });
  it("respeta vigencia, duración y límites", async () => {
    const a = await session(23, "05:00", "05:30", 40); await session(23, "05:40", "06:10", 40);
    await q("update promotions set active=true, ends_on=today_cl() - 1 where id=$1", [promo.id]); expect((await quote(one, a, 5)).total).toBe(25000); expect(await info()).toHaveLength(0);
    await q("update promotions set ends_on=null, starts_on=today_cl() + 1 where id=$1", [promo.id]); expect((await quote(one, a, 5)).total).toBe(25000);
    await q("update promotions set starts_on=null, plan_ids=array[$2::uuid] where id=$1", [promo.id, two.id]); expect((await quote(one, a, 5)).total).toBe(25000); expect((await quote(two, a, 5)).total).toBe(32000);
    await q("update promotions set plan_ids=array[$2::uuid,$3::uuid] where id=$1", [promo.id, one.id, two.id]); expect((await quote(one, a, 10)).total).toBe(40000);
    await q("update promotions set max_free_people=1 where id=$1", [promo.id]); expect((await quote(one, a, 10)).total).toBe(45000);
    await q("update promotions set max_uses_per_customer=1 where id=$1", [promo.id]); const e = mail(); expect((await book(one, a, { people: 5, email: e })).error).toBeNull();
    expect((await quote(one, a, 5, e)).total).toBe(25000); expect((await quote(one, a, 5, mail())).total).toBe(20000);
    const used = (await q("select count(*)::int c from booking_discounts d join bookings b on b.id=d.booking_id where promotion_id=$1 and is_occupying(b.status,b.expires_at)", [promo.id]))[0].c;
    await q("update promotions set max_uses=$2 where id=$1", [promo.id, used]); expect((await quote(one, a, 5)).total).toBe(25000); expect(await info()).toHaveLength(0);
  });
  it("los usos vigentes solo los ve quien administra promociones", async () => {
    expect((await anon().rpc("promotion_uses")).error).not.toBeNull(); expect((await me.rpc("promotion_uses")).error).not.toBeNull();
    const l = (await (await as("admin")).rpc("promotion_uses")).data as any[]; const [w] = await q("select count(distinct b.id)::int n from booking_discounts d join bookings b on b.id=d.booking_id where d.promotion_id=$1 and is_occupying(b.status,b.expires_at)", [promo.id]); expect(l.find((x) => x.promotion_id === promo.id)?.uses ?? 0).toBe(w.n);
  });
});

describe("sesiones del plan mensual", () => {
  let m: any, b: any, src: any[];
  const mine = async () => ((await me.rpc("my_swim_plans")).data as any[])[0];
  const use = (over: object, c: SupabaseClient = me) => c.rpc("use_plan_session", { p: { membership: m.id, gear_accepted: true, ...over } });
  const day = async (from: number, dows: number[]) => { for (let d = from; ; d++) { const [r] = await q("select extract(isodow from today_cl() + $1::int)::int w", [d]); if (dows.includes(r.w)) return d; } };
  beforeAll(async () => {
    const pl = await plan("NL-3X"); const [d1, d2] = [await day(4, [1]), await day(4, [3])];
    src = [await session(d1, "04:00", "04:30", 3), await session(d2, "04:00", "04:30", 3)];
    [b] = await q(`insert into bookings(code,user_id,activity_id,plan_id,contact_name,contact_email,contact_phone,participant_name,people,status,subtotal,total,period_start,period_end,start_time)
      values(new_booking_code(),$1,$2,$3,'Nadadora Plan','plan@nado.test','+56 9 1234 5678','Nadadora Plan',1,'pendiente_validacion',37000,37000,today_cl()-2,today_cl()+20,'04:00') returning *`, [uid, pl.activity_id, pl.id]);
    for (const s of src) await q("select allocate($1,$2,1)", [b.id, s.id]); await q("select confirm_booking_internal($1)", [b.id]);
    m = (await q("select * from memberships where booking_id=$1", [b.id]))[0];
  });
  it("muestra solo mi plan y sus sesiones pendientes", async () => {
    expect(await mine()).toMatchObject({ plan: expect.stringContaining("3 veces"), weekdays: [1, 3, 5], total: 2, attended: 0, sessions: [{ usable: true }, { usable: true }] });
    expect((await anon().rpc("my_swim_plans")).error).not.toBeNull(); expect(((await (await as("trabajador")).rpc("my_swim_plans")).data as any[]).filter((x) => x.id === m.id)).toHaveLength(0);
  });
  it("usa una sesión en otro horario permitido: libera el cupo antiguo, toma el nuevo y no cobra", async () => {
    const d = await day(4, [5]), t = await session(d, "04:35", "04:55", 1); const pays = (await q("select count(*)::int c from payments where booking_id=$1", [b.id]))[0].c;
    const r = await use({ from: src[0].date, date: t.date, time: t.start_time }); expect(r.error).toBeNull(); expect(r.data.token).toBe(b.public_token);
    expect((await slot(src[0])).remaining).toBe(3); expect((await slot(t)).remaining).toBe(0);
    expect((await q("select count(distinct session_id)::int c from booking_sessions where booking_id=$1", [b.id]))[0].c).toBe(2);
    expect((await q("select count(*)::int c from payments where booking_id=$1", [b.id]))[0].c).toBe(pays); expect((await q("select total from bookings where id=$1", [b.id]))[0].total).toBe(37000);
    expect((await me.from("plan_session_moves").select("*")).data).toEqual([expect.objectContaining({ from_date: src[0].date, to_date: t.date, recovered: false })]);
    expect((await use({ from: src[0].date, date: src[0].date, time: "04:00" })).error?.message).toMatch(/ya fue usada/);
  });
  it("respeta días del plan, vigencia, una sesión por día, cupos y dueño", async () => {
    const tue = await session(await day(4, [2]), "04:35", "04:55", 5); expect((await use({ from: src[1].date, date: tue.date, time: tue.start_time })).error?.message).toMatch(/lunes, miércoles, viernes/);
    const late = await session(await day(22, [1]), "04:35", "04:55", 5); expect((await use({ from: src[1].date, date: late.date, time: late.start_time })).error?.message).toMatch(/vigente/);
    const fri = (await mine()).sessions.find((s: any) => s.date !== src[1].date).date, full = await session(await day(11, [1]), "04:35", "04:55", 1); await book(one, full);
    expect((await use({ from: src[1].date, date: fri, time: "04:35" })).error?.message).toMatch(/Ya tienes una sesión de tu plan ese día/);
    expect((await use({ from: src[1].date, date: full.date, time: full.start_time })).error?.message).toMatch(/Sin cupos/); expect((await mine()).sessions).toHaveLength(2); // nada se pierde si falla
    const ok = await session(await day(11, [3]), "04:35", "04:55", 5);
    expect((await use({ from: src[1].date, date: ok.date, time: ok.start_time }, await as("trabajador"))).error?.message).toMatch(/No encontramos ese plan/); expect((await use({ from: src[1].date, date: ok.date, time: ok.start_time }, anon())).error).not.toBeNull();
    expect((await use({ from: src[1].date, date: ok.date, time: ok.start_time, gear_accepted: false })).error?.message).toMatch(/implementos/);
  });
  it("dos usos simultáneos de la misma sesión: solo uno resulta", async () => {
    const a = await session(await day(11, [5]), "04:35", "04:55", 5), c = await session(await day(11, [3]) , "04:00", "04:30", 5);
    const r = await Promise.all([use({ from: src[1].date, date: a.date, time: a.start_time }), use({ from: src[1].date, date: c.date, time: c.start_time })]);
    expect(r.filter((x) => !x.error)).toHaveLength(1); expect((await mine()).sessions).toHaveLength(2);
  });
  it("parte en 12 horas de anticipación y no depende del plazo de las reservas sueltas", async () => {
    const KEY = "plan_session_hours_before", put = (v: number | null, key = KEY) => q("update settings set value=$1::jsonb where key=$2", [v === null ? null : String(v), key]), [old] = await q("select value from settings where key='reschedule_hours_before'");
    expect((await q("select value from settings where key=$1", [KEY]))[0].value).toBe(12); expect((await mine()).hours).toBe(12);
    try {
      const s = (await mine()).sessions[0], [{ h }] = await q("select extract(epoch from min(s.starts_at) - now()) / 3600 h from booking_sessions bs join sessions s on s.id=bs.session_id where bs.booking_id=$1 and s.date=$2", [b.id, s.date]), usable = async () => (await mine()).sessions.find((x: any) => x.date === s.date).usable;
      await put(null, "reschedule_hours_before"); expect(await usable()).toBe(true); await put(Math.floor(+h)); expect(await usable()).toBe(true); await put(Math.floor(+h) + 1); expect(await usable()).toBe(false);
      const t = await session(await day(18, [1, 3, 5]), "04:35", "04:55", 2); expect((await use({ from: s.date, date: t.date, time: t.start_time })).error?.message).toMatch(new RegExp(`al menos ${Math.floor(+h) + 1} horas`));
      await put(null); expect((await use({ from: s.date, date: t.date, time: t.start_time })).error?.message).toMatch(/WhatsApp/);
    } finally { await put(12); await put(old.value, "reschedule_hours_before"); }
  });
  it("una sesión suspendida por el centro se puede recuperar aunque no quede anticipación", async () => {
    const s = (await mine()).sessions[0]; await q("update sessions set status='bloqueada' where id in (select session_id from booking_sessions where booking_id=$1) and date=$2", [b.id, s.date]);
    expect((await mine()).sessions.find((x: any) => x.date === s.date)).toMatchObject({ suspended: true, usable: true });
    const t = await session(await day(18, [1, 3, 5]), "04:00", "04:30", 2); const r = await use({ from: s.date, date: t.date, time: t.start_time }); expect(r.error).toBeNull();
    expect((await q("select recovered from plan_session_moves where booking_id=$1 order by created_at desc limit 1", [b.id]))[0].recovered).toBe(true);
  });
});
