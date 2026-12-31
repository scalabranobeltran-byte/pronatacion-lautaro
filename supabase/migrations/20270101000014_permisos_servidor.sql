-- El servidor (service_role) necesita permiso sobre todo lo creado después de la migración 3.
-- Algunos proyectos de Supabase lo dan por defecto y otros no: aquí queda explícito. No cambia lo que ven visitantes ni clientes.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant execute on functions to service_role;
