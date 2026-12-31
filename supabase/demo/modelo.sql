-- MODELO EN INTERNET: prepara un proyecto recién instalado para mostrarlo con datos ficticios.
-- 1) Ejecuta esta primera parte. 2) Ejecuta demo.sql. 3) Ejecuta el cierre del final.
-- Las personas de ejemplo no tienen contraseña: nadie puede entrar con ellas. Al panel entra solo quien tenga una cuenta real con rol.
do $$ begin if exists (select 1 from public.bookings) then raise exception 'Ya hay reservas en esta base. No se cambió nada.'; end if; end $$;
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', n || '@demo.test', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['profesor', 'cliente', 'convenio', 'trabajador']) n;

-- >>> aquí va demo.sql <<<

-- Cierre: la verificación en dos pasos sigue exigida y se enciende el aviso de demostración.
update public.settings set value = 'true' where key in ('staff_mfa', 'demo_mode');
