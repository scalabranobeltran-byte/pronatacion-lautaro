import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, as, cleanup, email, makeSession, person, plan, pool, q, service } from "./helpers";

let nl1: any;
beforeAll(async () => { await cleanup(); nl1 = await plan("NL-1H"); });
afterAll(async () => { await cleanup(); await q("delete from gift_cards where code ~ '^T[0-9]+$'"); await pool.end(); });
const book = (s: any, over: object = {}, client = anon()) => client.rpc("create_booking", { p: { plan_id: nl1.id, date: s.date, time: s.start_time, ...person(over) } });
const proof = (token: string, sha = crypto.randomUUID()) => service().rpc("submit_proof", { p_token: token, p_path: "x/y.jpg", p_mime: "image/jpeg", p_size: 10, p_sha256: sha });

describe("sobreventa", () => {
  it("25 clientes simultáneos por el último cupo: solo uno lo obtiene", async () => {
    const s = await makeSession(1);
    const r = await Promise.all(Array.from({ length: 25 }, () => book(s)));
    expect(r.filter((x) => !x.error)).toHaveLength(1);
    expect(r.filter((x) => x.error).every((x) => /Sin cupos/.test(x.error!.message))).toBe(true);
    expect((await q("select session_remaining($1) r", [s.id]))[0].r).toBe(0);
  });
  it("grupos simultáneos nunca superan la capacidad repartida en carriles", async () => {
    const s = await makeSession(4, undefined, [4, 5]);
    await Promise.all(Array.from({ length: 12 }, () => book(s, { people: 3 })));
    const lanes = await q("select lane_id, lane_taken(session_id,lane_id) t, capacity c from session_lanes where session_id=$1", [s.id]);
    expect(lanes.every((l) => l.t <= l.c)).toBe(true);
    expect(lanes.reduce((a, l) => a + l.t, 0)).toBe(6);
  });
  it("doble clic (misma clave de idempotencia) crea una sola reserva", async () => {
    const s = await makeSession(5); const p = person({ idempotency_key: crypto.randomUUID() });
    const r = await Promise.all([1, 2, 3].map(() => book(s, p)));
    expect(new Set(r.map((x) => x.data?.code)).size).toBe(1);
  });
  it("rechaza reserva duplicada de la misma persona", async () => {
    const s = await makeSession(5); const p = person();
    expect((await book(s, p)).error).toBeNull();
    expect((await book(s, p)).error?.message).toMatch(/ya tiene una reserva/);
  });
  it("dos actividades no pueden usar el mismo carril en horarios que se cruzan", async () => {
    const s = await makeSession(3);
    await expect(q(`with x as (insert into sessions(activity_id,date,start_time,end_time,starts_at,ends_at,is_manual)
      select (select id from activities where slug='agua-yoga'), date, start_time - interval '30 min', end_time + interval '20 min', now(), now(), true from sessions where id=$1 returning id)
      insert into session_lanes(session_id,lane_id,capacity,period) select id,6,3,'empty' from x`, [s.id])).rejects.toThrow();
  });
});

describe("retención de 15 minutos", () => {
  it("retiene 15 minutos, y al vencer libera el cupo sin esperar al cron", async () => {
    const s = await makeSession(1); const { data } = await book(s);
    const [b] = await q("select extract(epoch from expires_at-created_at)/60 m from bookings where code=$1", [data.code]);
    expect(Math.round(b.m)).toBe(15);
    expect((await book(s)).error).not.toBeNull();
    await q("update bookings set expires_at = now() - interval '1 second' where code=$1", [data.code]);
    expect((await q("select session_remaining($1) r", [s.id]))[0].r).toBe(1);
    expect((await proof(data.token)).error?.message).toMatch(/venció|no está esperando un comprobante/); // lo segundo, si otra reserva simultánea ya la marcó expirada
    expect((await book(s)).error).toBeNull();
  });
  it("con comprobante queda pendiente de validación, sin vencer y con el cupo retenido", async () => {
    const s = await makeSession(1); const { data } = await book(s);
    expect((await proof(data.token)).error).toBeNull();
    const [b] = await q("select status, expires_at from bookings where code=$1", [data.code]);
    expect(b).toEqual({ status: "pendiente_validacion", expires_at: null });
    expect((await book(s)).error).not.toBeNull();
  });
  it("avisa a la lista de espera cuando se libera un cupo", async () => {
    const s = await makeSession(1); const { data } = await book(s); const w = email();
    expect((await anon().rpc("join_waitlist", { p_session: s.id, p_name: "En Espera", p_email: w, p_phone: "", p_people: 1 })).error).toBeNull();
    await anon().rpc("cancel_booking", { p_token: data.token });
    expect(await q("select template from notifications where recipient=$1", [w])).toEqual([{ template: "cupo_disponible" }]);
  });
});

describe("pagos", () => {
  it("el cliente no puede declarar su propio comprobante ni aprobar su pago", async () => {
    const s = await makeSession(2); const { data } = await book(s);
    expect((await anon().rpc("submit_proof", { p_token: data.token, p_path: "x", p_mime: "image/png", p_size: 1, p_sha256: "x" })).error).not.toBeNull();
    const c = await as("cliente");
    expect((await c.rpc("review_payment", { p_booking: data.id, p_action: "aprobar", p_amount: 5000, p_reference: "1" })).error?.code).toBe("42501");
    const r = await as("profesor");
    expect((await r.rpc("review_payment", { p_booking: data.id, p_action: "aprobar", p_amount: 5000, p_reference: "1" })).error?.code).toBe("42501");
  });
  it("exige monto y referencia, detecta duplicados y confirma con QR", async () => {
    const s = await makeSession(5); const a = await as("admin"); const sha = crypto.randomUUID(), ref = "REF" + Date.now();
    const b1 = (await book(s)).data, b2 = (await book(s)).data;
    await proof(b1.token, sha); await proof(b2.token, sha);
    const [d] = await q("select duplicate_of from payment_proofs where booking_id=$1", [b2.id]);
    expect(d.duplicate_of).not.toBeNull();
    const rev = (id: string, amount: number, r: string | null) => a.rpc("review_payment", { p_booking: id, p_action: "aprobar", p_amount: amount, p_reference: r });
    expect((await rev(b1.id, 4000, ref)).error?.message).toMatch(/monto/);
    expect((await rev(b1.id, 5000, null)).error?.message).toMatch(/referencia/);
    expect((await rev(b1.id, 5000, ref)).error).toBeNull();
    expect((await rev(b2.id, 5000, ref)).error?.message).toMatch(/ya fue usada/);
    const bk = (await anon().rpc("get_booking", { p_token: b1.token })).data;
    expect(bk.status).toBe("confirmada"); expect(bk.tickets).toHaveLength(1);
    expect((await a.rpc("review_payment", { p_booking: b2.id, p_action: "rechazar", p_reason: "Comprobante repetido" })).error).toBeNull();
    expect((await q("select session_remaining($1) r", [s.id]))[0].r).toBe(4);
  });
  it("solicitar nuevo comprobante mantiene el cupo y permite reenviar", async () => {
    const s = await makeSession(1); const a = await as("admin"); const { data } = await book(s); await proof(data.token);
    expect((await a.rpc("review_payment", { p_booking: data.id, p_action: "solicitar", p_reason: "Imagen ilegible" })).error).toBeNull();
    expect((await q("select session_remaining($1) r", [s.id]))[0].r).toBe(0);
    expect((await proof(data.token)).error).toBeNull();
  });
});

describe("planes", () => {
  it("la mensualidad verifica TODAS las sesiones y se rechaza si una está llena", async () => {
    const p = await plan("NL-3X"); const [d] = await q("select (date_trunc('week', today_cl() + 12))::date::text d");
    const args = { plan_id: p.id, date: d.d, time: "13:30" };
    const quote = (await anon().rpc("quote_booking", { p: args })).data;
    expect(quote.available).toBe(true); expect(quote.sessions.length).toBeGreaterThanOrEqual(12); expect(quote.total).toBe(37000);
    const target = quote.sessions[7].session_id;
    await q("update sessions set status='bloqueada' where id=$1", [target]);
    await q("update sessions set status='programada' where id=$1", [target]);
    const filler = await plan("NL-1H");
    const rem = (await q("select session_remaining($1) r", [target]))[0].r; let left = rem;
    const adm = await as("admin");
    while (left > 0) { const n = Math.min(10, left); const r = await adm.rpc("create_booking", { p: { plan_id: filler.id, date: quote.sessions[7].date, time: "13:30", source: "presencial", ...person({ people: n }) } }); expect(r.error).toBeNull(); left -= n; }
    const r = await anon().rpc("create_booking", { p: { ...args, ...person() } });
    expect(r.error?.message).toMatch(/Sin cupos/);
  });
  it("el sábado atiende de 09:00 a 17:00; domingos y festivos siguen hasta las 13:30", async () => {
    const at = async (w: string) => (await q(`select to_char(sc.start_time,'HH24:MI') s, to_char(sc.end_time,'HH24:MI') e from schedules sc join activities a on a.id=sc.activity_id where a.slug='nado-libre' and sc.active and sc.course_id is null and ${w} order by 1`)).map((x: any) => `${x.s}-${x.e}`);
    const base = ["09:00-10:00", "10:10-11:10", "11:20-12:20", "12:30-13:30"];
    expect(await at("6=any(weekdays)")).toEqual([...base, "13:40-14:40", "14:50-15:50", "16:00-17:00"]); expect(await at("7=any(weekdays)")).toEqual(base); expect(await at("on_holidays")).toEqual(base);
    const [{ d }] = await q("select x::date::text d from generate_series(today_cl()+1, today_cl()+28, '1 day') x where extract(isodow from x)=6 and not is_holiday(x::date) limit 1"), one = await plan("NL-1H"), two = await plan("NL-2H");
    const quote = async (p: any, time: string) => (await anon().rpc("quote_booking", { p: { plan_id: p.id, date: d, time } })).data;
    expect(await quote(one, "16:00")).toMatchObject({ available: true, total: 5000 }); expect((await quote(two, "14:50")).sessions.map((s: any) => s.start)).toEqual(["14:50", "16:00"]);
  });
  it("un plan de horario fijo no acepta una hora que no existe todos sus días", async () => {
    const [{ sat }] = await q("select ((date_trunc('week', today_cl() + 7))::date + 5)::text sat");
    const ask = async (code: string, time: string, time_weekend?: string) => { const p = await plan(code), a = { plan_id: p.id, date: sat, time, time_weekend }; return { quote: await anon().rpc("quote_booking", { p: a }), book: () => anon().rpc("create_booking", { p: { ...a, ...person() } }) }; };
    for (const [code, time, wk] of [["NL-FDS1", "13:40"], ["NL-FDSPRO", "12:30"], ["NL-PRO", "14:40", "16:00"]] as const) { const r = await ask(code, time, wk); expect(r.quote.error?.message, code).toMatch(/no está disponible los domingos/); expect((await r.book()).error?.message, code).toMatch(/no está disponible los domingos/); }
    for (const [code, time, wk] of [["NL-FDS1", "12:30"], ["NL-FDSPRO", "11:20"], ["NL-PRO", "14:40", "12:30"], ["NL-FDS2", "14:50"]] as const) { const r = await ask(code, time, wk); expect(r.quote.error, code).toBeNull(); expect(r.quote.data.sessions.some((s: any) => s.session_id), code).toBe(true); }
  });
  it("PRO usa horario de semana y de fin de semana", async () => {
    const p = await plan("NL-PRO"); const [d] = await q("select (date_trunc('week', today_cl() + 12))::date::text d");
    const { data } = await anon().rpc("quote_booking", { p: { plan_id: p.id, date: d.d, time: "14:40", time_weekend: "09:00" } });
    expect(new Set(data.sessions.map((x: any) => x.start))).toEqual(new Set(["14:40", "09:00"])); expect(data.sessions.length).toBeGreaterThanOrEqual(28);
  });
  it("cupón y gift card", async () => {
    const s = await makeSession(20);
    const quote = (o: object) => anon().rpc("quote_booking", { p: { plan_id: nl1.id, date: s.date, time: s.start_time, ...o } });
    expect((await quote({ people: 1, coupon: "demo10" })).data.total).toBe(4500);
    expect((await quote({ people: 1, coupon: "NOEXISTE" })).error?.message).toMatch(/cupón/);
    const code = "T" + Date.now(); await q("insert into gift_cards(code,initial_amount,balance) values($1,5000,5000)", [code]);
    const { data } = await book(s, { gift_card: code }); expect(data.status).toBe("confirmada");
    expect((await q("select balance from gift_cards where code=$1", [code]))[0].balance).toBe(0);
  });
  it("escuela formativa exige evaluación aprobada", async () => {
    const p = await plan("EF-2X"); const c = await as("cliente"); const [d] = await q("select (date_trunc('week', today_cl() + 12))::date + 1 as x, ((date_trunc('week', today_cl() + 12))::date + 1)::text d");
    const args = { gear_accepted: true, plan_id: p.id, date: d.d, time: "18:00", name: "Camila Demo", phone: "912345678" };
    const st = await q("select id, full_name from students order by full_name");
    expect((await anon().rpc("create_booking", { p: { ...args, email: email() } })).error?.message).toMatch(/evaluación/);
    expect((await c.rpc("create_booking", { p: { ...args, email: email(), student_id: st.find((x) => /Benj/.test(x.full_name)).id } })).error?.message).toMatch(/evaluación/);
    expect((await c.rpc("create_booking", { p: { ...args, email: email(), student_id: st.find((x) => /Mart/.test(x.full_name)).id } })).error).toBeNull();
  });
});

describe("QR", () => {
  it("valida fecha, horario, estado y uso único", async () => {
    const r = await as("recepcion"); const a = await as("admin");
    expect((await r.rpc("check_in", { p_token: "falso" })).data.reason).toMatch(/no válido/);
    expect((await anon().rpc("check_in", { p_token: "x" })).error).not.toBeNull();
    const s = await makeSession(5); const { data } = await book(s); await proof(data.token);
    await a.rpc("review_payment", { p_booking: data.id, p_action: "aprobar", p_amount: 5000, p_reference: "QR" + Date.now() });
    const [t] = await q("select token from tickets where booking_id=$1", [data.id]);
    expect(t.token).toMatch(/^[0-9a-f]{64}$/);
    expect((await r.rpc("check_in", { p_token: t.token })).data.reason).toMatch(/para hoy/);
    // Trasladar la sesión a "ahora mismo"
    const c = await pool.connect();
    try { await c.query("set session_replication_role = replica"); await c.query("update sessions set date=today_cl(), starts_at=now()-interval '5 min', ends_at=now()+interval '40 min' where id=$1", [s.id]); }
    finally { await c.query("reset session_replication_role"); c.release(); }
    expect((await r.rpc("check_in", { p_token: t.token })).data).toMatchObject({ ok: true, activity: "Nado libre" });
    expect((await r.rpc("check_in", { p_token: t.token })).data).toMatchObject({ ok: false, reason: "Este ingreso ya fue utilizado" });
  });
});
