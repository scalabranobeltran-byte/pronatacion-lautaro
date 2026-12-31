import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, as, cleanup, makeSession, person, plan, pool, q, raw, service } from "./helpers";
import { totp } from "./totp";

let nl: any; const book = (s: any, over: object = {}) => ({ plan_id: nl.id, date: s.date, time: s.start_time, payment_method: "presencial", ...person(over) });
beforeAll(async () => { await cleanup(); nl = await plan("NL-1H"); });
afterAll(async () => { await cleanup(); await q("update settings set value='false' where key='staff_mfa'"); await q("delete from rate_hits where bucket like 'prueba%'"); await pool.end(); });

describe("un extraño con la clave pública", () => {
  it("no puede reservar ni llenar formularios sin pasar por el sitio", async () => {
    const s = await makeSession(4), c = raw();
    for (const [fn, a] of [["create_booking", { p: book(s) }], ["submit_contact", { p: { name: "Robot", email: "r@prueba.test", message: "hola hola" } }], ["submit_rental", { p: {} }], ["join_waitlist", { p_session: s.id, p_name: "Robot", p_email: "r@prueba.test", p_phone: "", p_people: 1 }],
      ["web_call", { p_fn: "create_booking", p: book(s) }], ["rate_hit", { p_bucket: "x", p_key: "x", p_max: 1, p_seconds: 1 }], ["rate_refund", { p_bucket: "x", p_key: "x" }], ["create_booking_core", { p: book(s) }], ["quote_booking_core", { p: { plan_id: nl.id } }], ["org_private", { p_org: s.id }], ["save_season", { p: {} }], ["staff_mfa_status", {}]] as [string, object][])
      expect((await c.rpc(fn, a)).error?.code, fn).toBe("42501");
    expect((await q("select session_remaining($1) r", [s.id]))[0].r).toBe(4);
  });
  it("no puede probar códigos de gift card ni cupones: la respuesta es igual para uno válido y uno falso", async () => {
    const [g] = await q("select code from gift_cards where active and balance > 0 limit 1"), ask = async (c: any, gift_card: string) => (await c.rpc("quote_booking", { p: { plan_id: nl.id, people: 1, gift_card } })).error?.message;
    for (const c of [raw(), await rawAs("cliente")]) { const ok = await ask(c, g.code); expect(ok).toMatch(/página de reserva/); expect(await ask(c, "FALSA-1")).toBe(ok); }
    expect((await anon().rpc("quote_booking", { p: { plan_id: nl.id, people: 1, gift_card: g.code } })).error).toBeNull(); // por el sitio sí funciona
  });
  it("solo puede ejecutar la lista conocida de funciones públicas", async () => {
    const r = await q("select proname from pg_proc where pronamespace='public'::regnamespace and has_function_privilege('anon',oid,'execute') order by 1");
    expect(r.map((x) => x.proname)).toEqual(["cancel_booking", "get_availability", "get_booking", "group_promos", "has_perm", "manages_org", "my_active_org", "my_role", "quote_booking", "reschedule_booking", "season_availability", "swim_availability", "teaches_booking", "today_cl"]);
  });
});
const rawAs = async (u: string) => { const c = raw(); await c.auth.signInWithPassword({ email: `${u}@demo.test`, password: process.env.DEMO_PASSWORD ?? "Demo-2027!" }); return c; };

describe("topes de reservas sin pagar", () => {
  it("cambiar el correo no sirve: 5 por teléfono", async () => {
    const s = await makeSession(20), phone = "+56 9 7777 1234"; const r = await Promise.all(Array.from({ length: 12 }, () => anon().rpc("create_booking", { p: book(s, { phone }) })));
    expect(r.filter((x) => !x.error)).toHaveLength(5); expect(r.find((x) => x.error)!.error!.message).toMatch(/este teléfono/);
  });
  it("3 por cuenta, aunque use otros correos y teléfonos, también por acceso directo", async () => {
    const s = await makeSession(20), c = await rawAs("trabajador"), me = (await c.auth.getUser()).data.user!.id;
    const had = (await q("select count(*)::int n from bookings where user_id=$1 and source='web' and status='pendiente_pago' and expires_at > now()", [me]))[0].n;
    const r = await Promise.all(Array.from({ length: 10 }, () => c.rpc("create_booking", { p: book(s) }))); expect(r.filter((x) => !x.error)).toHaveLength(3 - had);
  });
  it("hacerse pasar por el mesón no sirve para saltárselos", async () => {
    const s = await makeSession(4), p = { ...book(s), source: "presencial" };
    for (const c of [anon(), await as("cliente"), await rawAs("trabajador")]) for (const source of ["presencial", "whatsapp", "WEB", ""]) expect((await c.rpc("create_booking", { p: { ...p, source } })).error, source).not.toBeNull();
    expect((await q("select session_remaining($1) r", [s.id]))[0].r).toBe(4);
  });
  it("el mesón no tiene esos topes", async () => {
    const s = await makeSession(10), a = await as("recepcion"), phone = "+56 9 7777 5678";
    for (let i = 0; i < 6; i++) expect((await a.rpc("create_booking", { p: { ...book(s, { phone }), source: "presencial" } })).error).toBeNull();
  });
});

describe("límite de intentos", () => {
  it("60 intentos simultáneos con tope de 8: pasan 8. Los correctos se devuelven", async () => {
    const a = { p_bucket: "prueba", p_key: "k" + Date.now(), p_max: 8, p_seconds: 60 }, sb = service();
    const r = await Promise.all(Array.from({ length: 60 }, () => sb.rpc("rate_hit", a))); expect(r.filter((x) => x.data === true)).toHaveLength(8);
    await sb.rpc("rate_refund", { p_bucket: a.p_bucket, p_key: a.p_key }); expect((await sb.rpc("rate_hit", a)).data).toBe(true); expect((await sb.rpc("rate_hit", a)).data).toBe(false);
  });
});

describe("verificación en dos pasos", () => {
  it("con la contraseña robada no se ve ni se cambia nada; con el código del teléfono, sí", async () => {
    const e = `equipo${Date.now()}@prueba.test`, sb = service(), { data: u } = await sb.auth.admin.createUser({ email: e, password: "Demo-2027!", email_confirm: true }), id = u.user!.id;
    try {
      await q("update profiles set role='superadmin' where id=$1", [id]); await q("update settings set value='true' where key='staff_mfa'");
      const c = raw(); await c.auth.signInWithPassword({ email: e, password: "Demo-2027!" });
      const blocked = async (x: typeof c) => {
        expect((await x.from("v_bookings").select("id").limit(1)).data).toEqual([]); expect((await x.from("v_payments").select("id").limit(1)).data).toEqual([]);
        expect((await x.from("profiles").select("id")).data).toHaveLength(1); expect((await x.from("audit_log").select("id").limit(1)).data).toEqual([]); expect((await x.from("settings").select("key").eq("key", "bank")).data).toEqual([]);
        expect((await x.rpc("set_user_role", { p_user: id, p_role: "admin" })).error).not.toBeNull(); expect((await x.rpc("dashboard", { p_from: "2027-01-01", p_to: "2027-01-31" })).error).not.toBeNull();
        expect((await x.from("settings").update({ value: false }).eq("key", "staff_mfa").select()).data ?? []).toEqual([]); expect((await x.rpc("my_role")).data).toBe("cliente");
      };
      await blocked(c);
      const f = (await c.auth.mfa.enroll({ factorType: "totp", friendlyName: "Panel" })).data!; await blocked(c);
      expect((await c.auth.mfa.challengeAndVerify({ factorId: f.id, code: totp(f.totp.secret) === "000000" ? "000001" : "000000" })).error).not.toBeNull(); await blocked(c);
      expect((await c.auth.mfa.challengeAndVerify({ factorId: f.id, code: totp(f.totp.secret) })).error).toBeNull();
      expect((await c.from("v_bookings").select("id").limit(1)).data).toHaveLength(1); expect((await c.rpc("my_role")).data).toBe("superadmin");
      expect((await c.rpc("staff_mfa_status")).data.find((x: any) => x.user_id === id).active).toBe(true);
      // Aunque se apague la exigencia, quien ya lo activó lo sigue necesitando.
      expect((await c.from("settings").update({ value: false }).eq("key", "staff_mfa").select()).data).toHaveLength(1);
      const thief = raw(); await thief.auth.signInWithPassword({ email: e, password: "Demo-2027!" }); await blocked(thief);
      // Tampoco puede registrar su propio teléfono, quitar el de la persona ni cambiarle la contraseña o el correo.
      expect((await thief.auth.mfa.enroll({ factorType: "totp", friendlyName: "Ladrón" })).error).not.toBeNull(); expect((await thief.auth.mfa.unenroll({ factorId: f.id })).error).not.toBeNull();
      expect((await thief.auth.updateUser({ password: "Robada-2027!" })).error).not.toBeNull(); expect((await thief.auth.updateUser({ email: `ladron${Date.now()}@prueba.test` })).error).not.toBeNull();
      expect((await sb.auth.admin.mfa.listFactors({ userId: id })).data!.factors.map((x) => x.id)).toEqual([f.id]); await blocked(thief);
    } finally { await q("update settings set value='false' where key='staff_mfa'"); await sb.auth.admin.deleteUser(id); }
  });
  it("solo el superadministrador puede apagarla; el administrador puede guardar el resto de las reglas", async () => {
    const a = await as("admin"); expect((await a.from("settings").update({ value: true }).eq("key", "staff_mfa")).error).not.toBeNull();
    expect((await a.from("settings").update({ value: false }).eq("key", "staff_mfa")).error).toBeNull(); expect((await a.from("settings").update({ value: 15 }).eq("key", "onsite_grace_minutes")).error).toBeNull();
  });
  it("una instalación nueva parte con la verificación exigida, y si falta el ajuste también", async () => {
    const { sql } = await import("../scripts/build-install.mjs"); expect(sql).toMatch(/\('staff_mfa', 'true'/); const [r] = await q("select prosrc from pg_proc where proname='staff_verified'"); expect(r.prosrc).toMatch(/, true\)/);
  });
});
