import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { render } from "@/lib/notifications/templates";
import { toContact } from "@/lib/contact";
import { gearText, toGear } from "@/lib/gear";
import { bookingSchema, gearSchema, seasonContactSchema } from "@/lib/schemas";
import { bestPlan, perClass, savingOf, seasonAsk, toSeason } from "@/lib/season";
import { anon, as, person, plan, pool, q, service } from "./helpers";

/* Horario propio (22:00) en fechas lejanas: no toca la demo ni depende de sus cupos. */
let vg: any, vp: any, plans: Record<string, any>, before: any, sch: string, from: string; const TIME = "22:00";
let k = 0; const mail = () => `v${Date.now()}-${k++}@verano.test`; // correo propio: las otras pruebas corren en paralelo y limpian los suyos
const kid = (o: object = {}) => person({ email: mail(), participant_name: "Alumna " + Math.random().toString(36).slice(2, 9), age: 8, relationship: "Madre", ...o });
const book = (code: string, date: string, o: object = {}, c = anon()) => c.rpc("create_booking", { p: { plan_id: plans[code].id, date, time: TIME, ...kid(o) } });
const days = async (n: number, skip = 0) => (await q("select date::text d from sessions where activity_id=$1 and start_time=$2 and status='programada' and date > today_cl() order by date offset $3 limit $4", [vg.id, TIME, skip, n])).map((r) => r.d as string);
const wipe = () => q("delete from bookings where contact_email like '%@verano.test'");
beforeAll(async () => {
  await wipe(); before = (await q("select value from settings where key='season'"))[0].value; plans = Object.fromEntries((await q("select * from plans where code like 'VG-%' or code like 'VP-%'")).map((p) => [p.code, p]));
  [vg, vp] = await q("select * from activities where season is not null order by sort"); from = (await q("select (today_cl() + 7)::text d"))[0].d;
  sch = (await q("insert into schedules(activity_id, weekdays, start_time, end_time) values ($1, '{1,2,3,4,5}', $2, '22:50') returning id", [vg.id, TIME]))[0].id;
  await q("insert into schedule_lanes(schedule_id, lane_id, capacity) values ($1, 6, 2)", [sch]); expect((await (await as("admin")).rpc("sync_schedule", { p_schedule: sch })).error).toBeNull();
});
beforeEach(wipe);
afterAll(async () => { await wipe(); if (sch) await q("delete from schedules where id=$1", [sch]); if (before) await q("update settings set value=$1 where key='season'", [JSON.stringify(before)]); await q("update activities set is_public=true, enrollment_open=true where season is not null"); await pool.end(); });

describe("precios y ahorro", () => {
  it("los valores son los informados y el ahorro se calcula contra la clase individual", async () => {
    expect(Object.fromEntries(Object.entries(plans).map(([k, p]) => [k, p.price]))).toEqual({ "VG-1": 10000, "VG-5": 35000, "VG-10": 60000, "VP-1": 20000, "VP-5": 90000 });
    const g = [plans["VG-1"], plans["VG-5"], plans["VG-10"]], p = [plans["VP-1"], plans["VP-5"]];
    expect(g.map((x) => savingOf(x, g))).toEqual([0, 15000, 40000]); expect(g.map(perClass)).toEqual([10000, 7000, 6000]); expect(savingOf(p[1], p)).toBe(10000); expect(bestPlan(g)?.code).toBe("VG-10"); expect([vg.min_age, vp.min_age]).toEqual([6, 3]);
  });
  it("sin ahorro real no se anuncia uno", () => { const g = [{ price: 10000, classes_count: 1 }, { price: 50000, classes_count: 5 }, { price: 120000, classes_count: 10 }] as any[]; expect(g.map((x) => savingOf(x, g))).toEqual([0, 0, 0]); expect(bestPlan(g)).toBeNull(); });
  it("la migración no cambia tarifas de otros servicios ni duplica los cursos intensivos", async () => {
    const sql = readFileSync("supabase/migrations/20270101000007_verano.sql", "utf8"); expect(sql).not.toMatch(/update\s+(public\.)?plans/i); expect(sql).not.toMatch(/drop\s+table|truncate/i);
    expect((await plan("NL-1H")).price).toBe(5000); expect((await q("select price from plans p join activities a on a.id=p.activity_id where a.slug='cursos-intensivos'")).map((x) => x.price)).toEqual([47000]);
  });
});

describe("packs", () => {
  it("toma días hábiles consecutivos y salta los feriados", async () => {
    const [d1, d2, d3] = await days(3); await q("insert into special_dates(date, kind, reason) values ($1,'feriado','Prueba')", [d2]);
    try {
      await (await as("admin")).rpc("sync_schedule", { p_schedule: sch }); const { data, error } = await book("VG-5", d1); expect(error).toBeNull();
      const l = (await q("select s.date::text d from booking_sessions bs join sessions s on s.id=bs.session_id join bookings b on b.id=bs.booking_id where b.code=$1 order by 1", [data.code])).map((r) => r.d);
      expect(l).toHaveLength(5); expect(l[0]).toBe(d1); expect(l[1]).toBe(d3); expect(l).not.toContain(d2); expect(l.every((d: string) => ![0, 6].includes(new Date(d + "T12:00Z").getUTCDay()))).toBe(true); expect(l).toEqual([d1, ...(await days(4, 1))]);
    } finally { await wipe(); await q("delete from special_dates where date=$1 and reason='Prueba'", [d2]); await (await as("admin")).rpc("sync_schedule", { p_schedule: sch }); }
  });
  it("si una sola clase está llena, rechaza el pack completo y ofrece otro inicio", async () => {
    const d = await days(12); await Promise.all([1, 2].map(() => book("VG-1", d[3])));
    const quote = await anon().rpc("quote_booking", { p: { plan_id: plans["VG-5"].id, date: d[0], time: TIME, people: 1 } }); expect(quote.data?.available ?? false).toBe(false);
    const r = await book("VG-5", d[0]); expect(r.error?.message).toMatch(/Sin cupos|cupo/); expect((await q("select count(*)::int n from booking_sessions bs join bookings b on b.id=bs.booking_id join sessions s on s.id=bs.session_id where s.start_time=$1 and b.contact_email like '%@verano.test'", [TIME]))[0].n).toBe(2);
    const { data } = await anon().rpc("season_availability", { p_from: d[0] }); const next = data!.find((x: any) => x.plan_id === plans["VG-5"].id && x.start_time.startsWith(TIME)); expect(next.next_start).toBe(d[4]); expect((await book("VG-5", next.next_start)).error).toBeNull();
  });
  it("20 packs simultáneos por 2 cupos: solo entran 2 y ninguna clase se sobrevende", async () => {
    const [d] = await days(1); const r = await Promise.all(Array.from({ length: 20 }, (_, i) => book(i % 2 ? "VG-10" : "VG-5", d))); expect(r.filter((x) => !x.error)).toHaveLength(2);
    const [m] = await q("select max(lane_taken(sl.session_id, sl.lane_id)) t from session_lanes sl join sessions s on s.id=sl.session_id where s.activity_id=$1 and s.start_time=$2", [vg.id, TIME]); expect(m.t).toBe(2);
  });
  it("no se puede comenzar tan tarde que falten clases en la temporada", async () => { const [{ d }] = await q("select date::text d from sessions where activity_id=$1 and start_time=$2 and date > today_cl() order by date desc limit 1", [vg.id, TIME]); const r = await book("VG-10", d); expect(r.error).not.toBeNull(); expect((await book("VG-1", d)).error).toBeNull(); });
});

describe("inscripción", () => {
  it("respeta la edad mínima de cada curso y exige la edad", async () => {
    const [d] = await days(1); expect((await book("VG-1", d, { age: 5 })).error?.message).toMatch(/6 años/); expect((await book("VG-1", d, { age: null })).error?.message).toMatch(/edad/i); expect((await book("VG-1", d, { age: 6 })).error).toBeNull();
    const s = await q("select s.date::text d, to_char(s.start_time,'HH24:MI') t from season_availability() x join sessions s on s.date=x.next_start and s.start_time=x.start_time and s.activity_id=x.activity_id where x.plan_id=$1 and x.state in ('disponible','ultimos') limit 1", [plans["VP-1"].id]);
    const p = (age: number) => anon().rpc("create_booking", { p: { plan_id: plans["VP-1"].id, date: s[0].d, time: s[0].t, ...kid({ age }) } }); expect((await p(2)).error?.message).toMatch(/3 años/); expect((await p(3)).error).toBeNull();
  });
  it("un menor necesita apoderado; un adulto no; y siempre es una persona por inscripción", async () => {
    const [d] = await days(1); expect((await book("VG-1", d, { relationship: null })).error?.message).toMatch(/apoderado|parentesco/i); expect((await book("VG-1", d, { people: 2 })).error).not.toBeNull(); expect((await book("VG-1", d, { age: 40, relationship: null })).error).toBeNull();
    const { data } = await book("VG-1", d, { name: "Persona Apoderada" }); const [b] = await q("select participant_age, guardian_relationship, contact_name, gear_accepted_at is not null g from bookings where code=$1", [data.code]); expect(b).toEqual({ participant_age: 8, guardian_relationship: "Madre", contact_name: "Persona Apoderada", g: true });
  });
  it("la declaración de implementos es obligatoria en toda reserva en línea, aunque se declare otro origen", async () => {
    const [d] = await days(1); for (const gear_accepted of [false, null, "no"]) expect((await book("VG-1", d, { gear_accepted })).error).not.toBeNull(); expect((await book("VG-1", d, { gear_accepted: false, source: "whatsapp" })).error).not.toBeNull();
    const nl = await plan("NL-1H"), [s] = await q("select date::text d, start_time::text t from sessions s join activities a on a.id=s.activity_id where a.slug='nado-libre' and s.starts_at > now() + interval '2 days' and session_remaining(s.id) > 2 limit 1"); expect((await anon().rpc("create_booking", { p: { plan_id: nl.id, date: s.d, time: s.t, ...person({ email: mail(), gear_accepted: false }) } })).error?.message).toMatch(/implementos/);
  });
  it("el comprobante no confirma: solo administración, y recién entonces hay QR", async () => {
    const [d] = await days(1); const { data } = await book("VG-5", d); await service().rpc("submit_proof", { p_token: data.token, p_path: "x/v.jpg", p_mime: "image/jpeg", p_size: 10, p_sha256: crypto.randomUUID() });
    const st = async () => (await q("select b.status::text s, (select count(*)::int from tickets where booking_id=b.id) t from bookings b where code=$1", [data.code]))[0]; expect(await st()).toEqual({ s: "pendiente_validacion", t: 0 });
    expect((await (await as("profesor")).rpc("review_payment", { p_booking: data.id, p_action: "aprobar", p_amount: 35000, p_reference: "V1", p_reason: null, p_force: false, p_method: null })).error).not.toBeNull(); expect((await st()).s).toBe("pendiente_validacion");
    expect((await (await as("admin")).rpc("review_payment", { p_booking: data.id, p_action: "aprobar", p_amount: 35000, p_reference: "V" + Date.now(), p_reason: null, p_force: false, p_method: null })).error).toBeNull(); expect(await st()).toEqual({ s: "confirmada", t: 1 });
    const row = (await (await as("recepcion")).from("v_season_enrollments").select("*").eq("code", data.code).single()).data!; expect(row).toMatchObject({ classes_total: 5, classes_done: 0, classes_left: 5, attended: 0 }); expect(row.classes).toHaveLength(5);
    const cancel = await (await as("recepcion")).rpc("cancel_booking", { p_token: data.token, p_reason: "Prueba" }); expect(cancel.error).toBeNull(); expect((await q("select session_remaining(id) r from sessions where activity_id=$1 and date=$2 and start_time=$3", [vg.id, d, TIME]))[0].r).toBe(2);
  });
});

describe("temporada y permisos", () => {
  it("sin fechas, los horarios quedan por confirmar y no se inventan cupos", async () => {
    const c = await pool.connect(); try { await c.query("begin"); await c.query("update settings set value = value || '{\"starts_on\":null,\"ends_on\":null}' where key='season'"); await c.query("delete from session_lanes sl using sessions s join activities a on a.id=s.activity_id where s.id=sl.session_id and a.season is not null and not exists (select 1 from booking_sessions b where b.session_id=s.id)"); const { rows } = await c.query("select distinct state from season_availability()"); expect(rows).toEqual([{ state: "sin_configurar" }]); } finally { await c.query("rollback"); c.release(); }
  });
  it("solo quien administra el catálogo cambia la temporada; al cerrarla se oculta y no acepta reservas", async () => {
    const v = { active: true, name: "Verano 2027", starts_on: before.starts_on, ends_on: before.ends_on }; for (const u of ["cliente", "recepcion", "profesor"]) expect((await (await as(u)).rpc("save_season", { p: v })).error).not.toBeNull(); expect((await anon().rpc("save_season", { p: v })).error).not.toBeNull();
    const a = await as("admin"); expect((await a.rpc("save_season", { p: { ...v, ends_on: "2026-01-01" } })).error?.message).toMatch(/término/); expect((await a.rpc("save_season", { p: { ...v, ends_on: null } })).error).not.toBeNull();
    const [d] = await days(1); try { expect((await a.rpc("save_season", { p: { ...v, active: false } })).error).toBeNull(); expect((await book("VG-1", d)).error).not.toBeNull(); expect((await anon().from("activities").select("slug").not("season", "is", null)).data).toEqual([]); } finally { expect((await a.rpc("save_season", { p: v })).error).toBeNull(); }
    expect((await book("VG-1", d)).error).toBeNull();
  });
  it("alumnos, ingresos e implementos están protegidos por RLS", async () => {
    for (const c of [anon(), await as("cliente")]) { const r = await c.from("v_season_enrollments").select("code").like("contact_email", "verano%"); expect(r.data ?? []).toEqual([]); const i = await c.rpc("season_income", { p_from: "2020-01-01", p_to: "2099-01-01" }); expect(i.data ?? []).toEqual([]); }
    expect((await (await as("recepcion")).from("settings").update({ value: {} }).eq("key", "gear").select("key")).data ?? []).toEqual([]); expect((await anon().from("settings").select("key").in("key", ["gear", "season"])).data).toHaveLength(2);
    const inc = (await (await as("admin")).rpc("season_income", { p_from: "2020-01-01", p_to: "2099-01-01" })).data!; const [t] = await q("select coalesce(sum(b.total),0)::int t from bookings b join activities a on a.id=b.activity_id where a.season is not null and b.status='confirmada'"); expect(inc.reduce((n: number, r: any) => n + Number(r.income), 0)).toBe(t.t);
  });
});

describe("textos y validaciones", () => {
  it("el mensaje de WhatsApp es el solicitado", () => expect(seasonAsk("Verano 2027")).toBe("Hola, me gustaría inscribirme en los cursos de verano 2027 de PRONATACIÓN Pioneros Lautaro. Quisiera consultar por disponibilidad de cupos."));
  it("configuraciones dañadas no rompen el sitio", () => { expect(toSeason("x")).toEqual({ active: false, name: "Verano", starts_on: null, ends_on: null }); expect(toGear(null).items.map((i) => i.name)).toEqual(["Gorro de natación", "Lentes de natación", "Hawaianas o sandalias"]); expect(toGear({ items: [{ icon: "zzz", name: "Aletas" }, { name: "" }, null] }).items).toEqual([{ icon: "gorro", name: "Aletas", text: "", active: true }]); expect(toGear({ items: [{ name: "Tabla", active: false }] }).items).toEqual([]); });
  it("el formulario pide apoderado solo a menores y el servidor descarta datos inválidos", () => {
    const b = { participant_name: "Ana Prueba", email: "a@b.cl", phone: `+56 9 ${Math.floor(1e7 + Math.random() * 8.9e7)}` }, s = seasonContactSchema(6); expect(s.safeParse({ ...b, age: "8" }).success).toBe(false); expect(s.safeParse({ ...b, age: "5", name: "Persona Uno", relationship: "Madre" }).success).toBe(false); expect(s.parse({ ...b, age: "8", name: "Persona Uno", relationship: "Madre" })).toMatchObject({ name: "Persona Uno", age: 8 }); expect(s.parse({ ...b, age: "30" })).toMatchObject({ name: "Ana Prueba", relationship: undefined });
    expect(gearSchema.safeParse({ title: "Hola", subtitle: "", closing: "", items: [{ icon: "gorro", name: "", text: "", active: true }], also: [] }).success).toBe(false); expect(bookingSchema.safeParse({ ...b, name: "Persona Uno", plan_id: crypto.randomUUID(), idempotency_key: crypto.randomUUID(), people: 1, gear_accepted: "si" }).success).toBe(false);
  });
  it("los correos incluyen las fechas de todas las clases y los implementos vigentes", () => {
    const p = { code: "PN-1", token: "t", name: "Persona <b>", activity: "Curso grupal de verano", plan: "5 clases", total: 35000, date: "2027-01-04T15:00:00Z", classes: ["2027-01-04", "2027-01-05"].map((date) => ({ date, start: "12:00" })) }, g = toGear({ items: [{ icon: "gorro", name: "Gorro <x>" }], also: [] });
    const m = render("pago_aprobado", p, toContact(null), g)!; expect(m.html).toContain("Tus 2 clases"); expect(m.html).toContain("lun, 4 ene"); expect(m.text).toMatch(/2\. mar, 5 ene, 12:00/); expect(m.html).toContain("gorro &#60;x&#62;"); expect(m.html).not.toContain("<x>"); expect(gearText(g)).toBe("Son de uso obligatorio: gorro <x>.");
  });
});
