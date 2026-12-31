-- Recepción también aprueba y rechaza pagos: transferencias, efectivo y tarjetas. Decisión del centro.
-- No cambia nada más: precios, configuración y roles siguen fuera de su alcance.
-- Para dejar a recepción solo con tarjetas, quítale «pagos.aprobar» en Configuración → Roles y permisos.
insert into public.role_permissions (role, permission) values ('recepcion', 'pagos.aprobar') on conflict do nothing;
