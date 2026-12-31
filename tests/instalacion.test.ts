import { readdirSync, readFileSync } from "node:fs";
import { afterAll, expect, test } from "vitest";
import { sql } from "../scripts/build-install.mjs";
import { pool, q } from "./helpers";

afterAll(() => pool.end());

test("el instalador de un solo archivo está al día con las migraciones (npm run db:bundle)", () => {
  expect(readFileSync("supabase/instalacion.sql", "utf8")).toBe(sql);
  for (const f of readdirSync("supabase/migrations").filter((x) => x.endsWith(".sql"))) expect(sql).toContain(f);
});
test("el servidor tiene permiso sobre todas las tablas y funciones, sin depender de los permisos por defecto de Supabase", async () => {
  const rows = await q("select (select count(*)::int from pg_class where relnamespace='public'::regnamespace and relkind in ('r','v') and not has_table_privilege('service_role',oid,'select')) t, (select count(*)::int from pg_proc where pronamespace='public'::regnamespace and not has_function_privilege('service_role',oid,'execute')) f");
  expect(rows[0]).toEqual({ t: 0, f: 0 });
});
