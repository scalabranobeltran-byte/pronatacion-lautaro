import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, as, cleanup, makeSession, person, plan, pool, q, service } from "./helpers";

let nl1: any;
beforeAll(async () => { await cleanup(); nl1 = await plan("NL-1H"); });
/** Quita a recepción el permiso de aprobar, para probar el modo solo tarjetas, y lo devuelve siempre. */
const cardsOnly = async (run: () => Promise<void>) => { await q("delete from role_permissions where role='recepcion' and permission='pagos.aprobar'"); try { await run(); } finally { await q("insert into role_permissions (role, permission) values ('recepcion','pagos.aprobar') on conflict do nothing"); } };
afterAll(async () => { await cleanup(); await q("update settings set value='true' where key='onsite_pay'"); await pool.end(); });
/** Cada prueba usa una sesión propia, dentro del periodo reservable. */
const session = (capacity: number) => makeSession(capacity, "today_cl() + 21");
const book = (s: any, over: object = {}, client = anon()) => client.rpc("create_booking", { p: { plan_id: nl1.id, date: s.date, time: s.start_time, ...person({ payment_method: "presencial", ...over }) } });
/** Plan de fin de semana: sábados y domingos a la misma hora. */
const monthly = async (client: any, over: object) => client.rpc("create_booking", { p: { plan_id: (await plan("NL-FDS1")).id, date: (await q("select today_cl()::text d"))[0].d, time: "12:30", ...person(over) } });
const row = async (id: string) => (await q("select status::text, payment_method, expires_at, status_reason from bookings where id=$1", [id]))[0];
const left = async (id: string) => (await q("select session_remaining($1) r", [id]))[0].r;

describe("reservar en línea y pagar en el centro", () => {
  it("guarda el cupo hasta 15 minutos después de la entrada, sin confirmarlo ni entregar QR", async () => {
    const s = await session(2), { data, error } = await book(s); expect(error).toBeNull(); expect(data.status).toBe("pendiente_pago");
    expect((await q("select b.expires_at = x.starts_at + interval '15 min' ok from bookings b join booking_sessions bs on bs.booking_id=b.id join sessions x on x.id=bs.session_id where b.id=$1", [data.id]))[0].ok).toBe(true);
    const v = (await anon().rpc("get_booking", { p_token: data.token })).data; expect(v).toMatchObject({ status: "pendiente_pago", payment_method: "presencial", bank: null, tickets: null, can_cancel: true });
    expect(await left(s.id)).toBe(1); expect((await q("select count(*)::int n from tickets where booking_id=$1", [data.id]))[0].n).toBe(0);
  });
  it("20 personas a la vez por el último cupo: una sola lo obtiene", async () => {
    const s = await session(1), r = await Promise.all(Array.from({ length: 20 }, () => book(s)));
    expect(r.filter((x) => !x.error)).toHaveLength(1); expect(await left(s.id)).toBe(0);
  });
  it("si no se registra el pago, el cupo se libera solo", async () => {
    const s = await session(1), { data } = await book(s); await q("update bookings set expires_at = now() - interval '1 minute' where id=$1", [data.id]);
    expect(await left(s.id)).toBe(1); await service().rpc("expire_holds"); expect(await row(data.id)).toMatchObject({ status: "expirada", status_reason: "No se registró el pago en el centro" });
    const a = await as("admin"); expect((await a.rpc("review_payment", { p_booking: data.id, p_action: "aprobar", p_amount: 5000, p_method: "debito" })).error).not.toBeNull();
  });
  it("el cliente no puede declararse pagado con tarjeta ni adjuntar un comprobante", async () => {
    const s = await session(6);
    for (const m of ["debito", "credito", "efectivo"]) expect((await book(s, { payment_method: m })).error?.message).toMatch(/Medio de pago no disponible/);
    const { data } = await book(s, { confirm: true }); expect((await row(data.id)).status).toBe("pendiente_pago"); // "confirm" solo vale para el equipo
    expect((await service().rpc("submit_proof", { p_token: data.token, p_path: "x/y.jpg", p_mime: "image/jpeg", p_size: 10, p_sha256: crypto.randomUUID() })).error?.message).toMatch(/se paga en el centro/);
  });
  it("solo vale para pases de un día: un plan de fin de semana en línea sigue con transferencia", async () => {
    const r = await monthly(anon(), { payment_method: "presencial" }); expect(r.error?.message).toMatch(/Los planes se pagan por transferencia o directamente en recepción/);
    const t = await monthly(anon(), {}); expect(t.error).toBeNull(); expect(await row(t.data.id)).toMatchObject({ status: "pendiente_pago", payment_method: "transferencia" });
  });
  it("la administración puede apagar la opción", async () => {
    const s = await session(3); await q("update settings set value='false' where key='onsite_pay'");
    try { expect((await book(s)).error?.message).toMatch(/se pagan por transferencia/); } finally { await q("update settings set value='true' where key='onsite_pay'"); }
    expect((await book(s)).error).toBeNull();
  });
  it("un mismo correo no puede acaparar más de 3 cupos sin pagar", async () => {
    const e = `acapara-${Date.now()}@prueba.test`; for (let i = 0; i < 3; i++) expect((await book(await session(2), { email: e })).error).toBeNull();
    expect((await book(await session(2), { email: e })).error?.message).toMatch(/3 reservas esperando pago/);
  });
});

describe("cobro en recepción", () => {
  it("al registrar débito o crédito se confirma y recién ahí aparece el QR", async () => {
    const a = await as("admin");
    for (const m of ["debito", "credito"]) {
      const s = await session(2), { data } = await book(s); const pay = (o: object) => a.rpc("review_payment", { p_booking: data.id, p_action: "aprobar", p_amount: 5000, ...o });
      expect((await pay({})).error?.message).toMatch(/con qué medio pagó/); expect((await pay({ p_method: "bitcoin" })).error?.message).toMatch(/no válido/); expect((await pay({ p_method: m, p_amount: 4000 })).error?.message).toMatch(/cubrir el total/);
      expect((await pay({ p_method: m })).error).toBeNull(); expect(await row(data.id)).toMatchObject({ status: "confirmada", payment_method: m });
      expect((await q("select status::text, method, verified_amount from payments where booking_id=$1", [data.id]))[0]).toEqual({ status: "aprobado", method: m, verified_amount: 5000 });
      expect((await anon().rpc("get_booking", { p_token: data.token })).data.tickets).toHaveLength(1);
    }
  });
  it("solo quien tiene permiso registra el pago", async () => {
    const { data } = await book(await session(2)); const o = { p_booking: data.id, p_action: "aprobar", p_amount: 5000, p_method: "debito" };
    for (const c of [anon(), await as("cliente"), await as("profesor")]) expect((await c.rpc("review_payment", o)).error).not.toBeNull();
    expect((await row(data.id)).status).toBe("pendiente_pago");
  });
  it("recepción cobra con débito o crédito, y queda registrado quién lo hizo", async () => {
    const r = await as("recepcion"), [{ id }] = await q("select id from profiles where email='recepcion@demo.test'");
    for (const m of ["debito", "credito"]) { const { data } = await book(await session(2)); expect((await r.rpc("review_payment", { p_booking: data.id, p_action: "aprobar", p_amount: 5000, p_method: m })).error).toBeNull(); expect(await row(data.id)).toMatchObject({ status: "confirmada", payment_method: m }); expect((await q("select reviewed_by from payments where booking_id=$1", [data.id]))[0].reviewed_by).toBe(id); }
    const s = await session(2), v = await book(s, { payment_method: "debito", confirm: true, source: "presencial" }, r); expect(v.error).toBeNull(); expect((await row(v.data.id)).status).toBe("confirmada");
  });
  it("recepción aprueba y rechaza transferencias con las mismas exigencias, y no cambia precios ni roles", async () => {
    const r = await as("recepcion"), ref = "RC" + Date.now(), sent = async () => { const { data } = await book(await session(2), { payment_method: "transferencia" }); await service().rpc("submit_proof", { p_token: data.token, p_path: "x/y.jpg", p_mime: "image/jpeg", p_size: 10, p_sha256: crypto.randomUUID() }); return data.id as string; };
    const rev = (id: string, o: object) => r.rpc("review_payment", { p_booking: id, p_action: "aprobar", p_amount: 5000, ...o }), a = await sent(), b = await sent();
    expect((await rev(a, {})).error?.message).toMatch(/referencia bancaria/); expect((await rev(a, { p_amount: 100, p_reference: ref })).error?.message).toMatch(/cubrir el total/); expect((await rev(a, { p_reference: ref })).error).toBeNull(); expect((await row(a)).status).toBe("confirmada");
    expect((await rev(b, { p_reference: ref })).error?.message).toMatch(/ya fue usada/); expect((await rev(b, { p_action: "rechazar", p_reason: "Comprobante repetido" })).error).toBeNull(); expect((await row(b)).status).toBe("rechazada");
    expect((await r.from("plans").update({ price: 1 }).eq("id", nl1.id).select()).data ?? []).toEqual([]); expect((await r.from("settings").update({ value: 1 }).eq("key", "hold_minutes").select()).data ?? []).toEqual([]);
    expect((await r.from("role_permissions").insert({ role: "recepcion", permission: "usuarios.roles" })).error).not.toBeNull();
  });
  it("sin el permiso de aprobar, recepción queda solo con tarjetas: ni transferencias, ni efectivo, ni rechazos", () => cardsOnly(async () => {
    const r = await as("recepcion"), { data } = await book(await session(2)), rev = (id: string, o: object) => r.rpc("review_payment", { p_booking: id, p_action: "aprobar", p_amount: 5000, ...o });
    for (const o of [{ p_method: "transferencia", p_reference: "R1" }, { p_method: "efectivo" }, {}, { p_action: "rechazar", p_reason: "No corresponde", p_method: "debito" }]) expect((await rev(data.id, o)).error?.code).toBe("42501");
    expect((await row(data.id)).status).toBe("pendiente_pago"); expect((await rev(data.id, { p_method: "debito", p_amount: 100 })).error?.message).toMatch(/cubrir el total/);
    const t = await book(await session(2), { payment_method: "transferencia" }); await service().rpc("submit_proof", { p_token: t.data.token, p_path: "x/y.jpg", p_mime: "image/jpeg", p_size: 10, p_sha256: crypto.randomUUID() });
    expect((await rev(t.data.id, { p_method: "debito" })).error?.code).toBe("42501"); expect((await row(t.data.id)).status).toBe("pendiente_validacion");
    const s = await session(2); for (const m of ["efectivo", "transferencia"]) expect((await book(s, { payment_method: m, confirm: true, source: "presencial", reference: "R2" }, r)).error).toMatchObject({ code: "42501" }); expect(await left(s.id)).toBe(2);
  }));
  it("el número de la máquina puede repetirse; la referencia de una transferencia, no", async () => {
    const a = await as("admin"), ref = "OP" + Date.now(), pay = async (m: string) => { const { data } = await book(await session(2)); return a.rpc("review_payment", { p_booking: data.id, p_action: "aprobar", p_amount: 5000, p_method: m, p_reference: ref }); };
    for (const m of ["debito", "credito", "transferencia"]) expect((await pay(m)).error).toBeNull(); expect((await pay("transferencia")).error?.message).toMatch(/ya fue usada/);
  });
  it("una venta en recepción con tarjeta queda confirmada al instante, también la de un plan de fin de semana", async () => {
    const a = await as("admin"), s = await session(3), { data, error } = await book(s, { payment_method: "credito", confirm: true, source: "presencial", reference: "000123" }, a);
    expect(error).toBeNull(); expect(await row(data.id)).toMatchObject({ status: "confirmada", payment_method: "credito" });
    const m = await monthly(a, { payment_method: "debito", confirm: true, source: "presencial" }); expect(m.error).toBeNull(); expect(await row(m.data.id)).toMatchObject({ status: "confirmada", payment_method: "debito" });
  });
});
