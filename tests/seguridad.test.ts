import { afterAll, describe, expect, it } from "vitest";
import { anon, as, pool, q } from "./helpers";
afterAll(() => pool.end());

describe("RLS", () => {
  it("un visitante no lee ninguna tabla con datos personales", async () => {
    for (const t of ["profiles", "students", "bookings", "payments", "payment_proofs", "tickets", "attendance", "organizations", "org_members", "waitlist", "notifications", "audit_log", "gift_cards", "promotions", "contact_messages", "rental_requests", "v_bookings", "v_payments", "v_roster"]) {
      const { data, error } = await anon().from(t).select("*").limit(1);
      expect(error !== null || data!.length === 0, t).toBe(true);
    }
  });
  it("todas las tablas tienen RLS activo", async () => {
    expect(await q("select tablename from pg_tables where schemaname='public' and not rowsecurity")).toEqual([]);
  });
  it("precios de convenio ocultos sin validación y visibles para el trabajador validado", async () => {
    expect((await anon().from("plans").select("code").eq("convenio_only", true)).data).toEqual([]);
    expect((await (await as("cliente")).from("plans").select("code").eq("convenio_only", true)).data).toEqual([]);
    expect((await (await as("trabajador")).from("plans").select("code").eq("convenio_only", true)).data!.length).toBe(9);
    const [p] = await q("select id from plans where code='CV-2X'");
    expect((await anon().rpc("quote_booking", { p: { plan_id: p.id, date: "2027-01-05", time: "07:40" } })).error?.message).toMatch(/no existe/);
  });
  it("los datos bancarios no son públicos", async () => {
    expect((await anon().from("settings").select("key").eq("key", "bank")).data).toEqual([]);
  });
  it("un cliente solo ve lo suyo y no puede escalar de rol", async () => {
    const c = await as("cliente"); const me = (await c.auth.getUser()).data.user!.id;
    const { data } = await c.from("v_bookings").select("user_id"); expect(data!.length).toBeGreaterThan(0); expect(data!.every((x) => x.user_id === me)).toBe(true);
    expect((await c.from("profiles").select("id")).data).toHaveLength(1);
    expect((await c.from("profiles").update({ role: "superadmin" }).eq("id", me)).error).not.toBeNull();
    expect((await c.rpc("set_user_role", { p_user: me, p_role: "admin" })).error).not.toBeNull();
    expect((await c.from("plans").update({ price: 1 }).neq("price", -1).select()).data ?? []).toEqual([]);
    expect((await c.from("bookings").update({ status: "confirmada" }).eq("user_id", me)).error).not.toBeNull();
  });
  it("el rol enviado en los metadatos de registro se ignora", async () => {
    const [r] = await q("select prosrc from pg_proc where proname='handle_new_user'"); expect(r.prosrc).not.toMatch(/->>'role'/);
  });
  it("el profesor solo ve reservas de sus clases; recepción no edita precios", async () => {
    const p = await as("profesor"); const { data } = await p.from("v_bookings").select("activity"); expect(data!.every((x) => !["Nado libre", "Hidrogimnasia", "Agua yoga"].includes(x.activity))).toBe(true);
    expect((await (await as("recepcion")).from("plans").update({ price: 1 }).neq("price", -1).select()).data ?? []).toEqual([]);
  });
  it("comprobantes: bucket privado", async () => {
    expect((await anon().storage.from("comprobantes").download("demo/comprobante-demo.jpg")).error).not.toBeNull();
    expect((await (await as("cliente")).storage.from("comprobantes").download("demo/comprobante-demo.jpg")).error).not.toBeNull();
    expect((await (await as("cliente")).storage.from("comprobantes").upload("x.jpg", new Blob(["x"], { type: "image/jpeg" }))).error).not.toBeNull();
    expect((await (await as("admin")).storage.from("comprobantes").download("demo/comprobante-demo.jpg")).error).toBeNull();
  });
  it("los cambios administrativos quedan auditados", async () => {
    const a = await as("admin"); const [p] = await q("select id from plans where code='AY-1'");
    await a.from("plans").update({ price: 7001 }).eq("id", p.id); await a.from("plans").update({ price: 7000 }).eq("id", p.id);
    const { data } = await a.from("audit_log").select("*").eq("table_name", "plans").order("id", { ascending: false }).limit(1);
    expect(data![0]).toMatchObject({ actor_email: "admin@demo.test", action: "UPDATE" }); expect(data![0].new_data.price).toBe(7000);
  });
  it("convenio: el encargado ve solo su organización; planilla requiere autorización", async () => {
    const m = await as("convenio"); expect((await m.from("v_org_members").select("organization_id")).data!.length).toBeGreaterThan(1);
    expect((await m.from("organizations").select("name")).data).toHaveLength(1);
    expect((await m.from("v_payments").select("method")).data!.every((x) => x.method === "planilla")).toBe(true);
  });
});
