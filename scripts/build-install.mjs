// Une todas las migraciones en supabase/instalacion.sql, para instalar desde el editor SQL de Supabase sin usar comandos.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const dir = "supabase/migrations/", files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const rows = files.map((f) => { const [, version, name] = f.match(/^(\d+)_(.+)\.sql$/); return `('${version}', '${name}')`; }).join(",\n  ");
export const sql = `-- PRONATACIÓN: instalación completa en un proyecto NUEVO de Supabase.
-- Generado con "npm run db:bundle" a partir de supabase/migrations. No lo edites a mano.
-- Uso: Supabase → SQL Editor → pega todo este archivo → Run. Si algo falla, no queda nada a medias.
begin;
do $instalar$ begin
  if to_regclass('public.bookings') is not null then raise exception 'Este proyecto ya tiene Pronatación instalado. No se cambió nada.'; end if;
end $instalar$;

${files.map((f) => `-- ═════════ ${f} ═════════\n${readFileSync(dir + f, "utf8").trim()}\n`).join("\n")}
-- Deja registrado qué se instaló, para que las próximas actualizaciones apliquen solo lo nuevo.
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations (version, name) values
  ${rows}
on conflict (version) do nothing;
commit;
notify pgrst, 'reload schema';
`;
if (process.argv[1]?.endsWith("build-install.mjs")) { writeFileSync("supabase/instalacion.sql", sql); console.log(`supabase/instalacion.sql: ${files.length} migraciones, ${Math.round(sql.length / 1024)} KB`); }
