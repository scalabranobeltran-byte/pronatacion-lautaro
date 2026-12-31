// Carga datos ficticios. Se niega a correr contra una base que no sea local salvo ALLOW_DEMO_SEED=si.
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { readFileSync } from "node:fs";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const key = process.env.SUPABASE_SECRET_KEY;
const db = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const local = (u) => ["127.0.0.1", "localhost"].includes(new URL(u).hostname);
if (!(local(url) && local(db)) && process.env.ALLOW_DEMO_SEED !== "si") {
  console.error("Bloqueado: la base no es local. Los datos demo no van a producción."); process.exit(1);
}
if (!key) { console.error("Falta SUPABASE_SECRET_KEY (ver .env.example)."); process.exit(1); }
const password = process.env.DEMO_PASSWORD ?? "Demo-2027!";
const admin = createClient(url, key, { auth: { persistSession: false } });
for (const n of ["superadmin", "admin", "recepcion", "profesor", "cliente", "convenio", "trabajador"]) {
  const { error } = await admin.auth.admin.createUser({ email: `${n}@demo.test`, password, email_confirm: true });
  if (error && !/already/i.test(error.message)) throw error;
}
const c = new pg.Client({ connectionString: db }); await c.connect();
if ((await c.query("select 1 from organizations where join_code='EMPRESADEMO'")).rowCount) { console.log("Los datos demo ya estaban cargados."); await c.end(); process.exit(0); }
await c.query("begin"); await c.query(readFileSync(new URL("../supabase/demo/demo.sql", import.meta.url), "utf8")); await c.query("commit"); await c.end();
await admin.storage.from("comprobantes").upload("demo/comprobante-demo.jpg", readFileSync(new URL("../public/img/comprobante-demo.jpg", import.meta.url)), { contentType: "image/jpeg", upsert: true });
console.log(`Demo lista. Usuarios *@demo.test con clave: ${password}`);
