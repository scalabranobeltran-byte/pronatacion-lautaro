-- Blindaje: verificación en dos pasos del equipo, límite de intentos y cierre de accesos directos.

-- ───────────── 1. Verificación en dos pasos ─────────────
insert into public.settings (key, value, is_public, label, description) values ('staff_mfa', 'true', false, 'Exigir verificación en dos pasos al equipo',
  'Además de la contraseña, cada persona del equipo ingresa un código de su teléfono. Sin ese código no se puede abrir el panel.') on conflict (key) do nothing;

-- Verdadero si la sesión pasó el segundo paso. Quien ya lo activó siempre debe pasarlo, aunque el ajuste esté apagado.
create function public.staff_verified() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'aal', '') = 'aal2'
    or (not coalesce((select value = 'true'::jsonb from settings where key = 'staff_mfa'), true)
        and not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')) $$;

-- Sin el segundo paso, una cuenta del equipo no tiene ningún permiso: vale lo mismo que la de un cliente.
create or replace function public.has_perm(p text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (pr.role = 'superadmin' or exists (select 1 from role_permissions rp where rp.role = pr.role and rp.permission = p))
      and (pr.role not in ('superadmin','admin','recepcion','profesor') or staff_verified())
    from profiles pr where pr.id = auth.uid() and pr.active), false) $$;
create or replace function public.my_role() returns public.app_role language sql stable security definer set search_path = public as $$
  select case when role not in ('superadmin','admin','recepcion','profesor') or staff_verified() then role else 'cliente'::app_role end
    from profiles where id = auth.uid() and active $$;
create or replace function public.teaches_booking(p_booking uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from booking_sessions bs
     join sessions s on s.id = bs.session_id
     join session_lanes sl on sl.session_id = bs.session_id and sl.lane_id = bs.lane_id
     join instructors i on i.id in (s.instructor_id, sl.instructor_id)
     join profiles pr on pr.id = i.profile_id and pr.active
     where bs.booking_id = p_booking and i.profile_id = auth.uid()) and staff_verified() $$;

-- Solo el superadministrador decide si el segundo paso es obligatorio.
create function public.guard_mfa_setting() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.key = 'staff_mfa' and (tg_op = 'INSERT' or new.value is distinct from old.value) and auth.uid() is not null and my_role() is distinct from 'superadmin' then
    raise exception 'Solo un superadministrador puede cambiar la verificación en dos pasos.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_mfa_setting before insert or update on public.settings for each row execute function public.guard_mfa_setting();

-- Quién del equipo ya lo activó
create function public.staff_mfa_status() returns table (user_id uuid, active boolean) language plpgsql stable security definer set search_path = public as $$
begin
  perform require_perm('usuarios.roles');
  return query select p.id, exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')
    from profiles p where p.role in ('superadmin','admin','recepcion','profesor');
end $$;

-- ───────────── 2. Límite de intentos ─────────────
-- "key" es una huella irreversible de la dirección de red: nunca se guarda la dirección.
create table public.rate_hits (id bigint generated always as identity primary key, bucket text not null, key text not null, at timestamptz not null default now());
create index rate_hits_idx on public.rate_hits (bucket, key, at);
alter table public.rate_hits enable row level security;

-- Cuenta el intento y devuelve si se permite. Se cuenta ANTES de probar: mil intentos simultáneos no se saltan el tope.
create function public.rate_hit(p_bucket text, p_key text, p_max int, p_seconds int) returns boolean language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_bucket || ':' || p_key, 0));
  delete from rate_hits where at < now() - interval '2 days';
  select count(*) into v_n from rate_hits where bucket = p_bucket and key = p_key and at > now() - make_interval(secs => p_seconds);
  if v_n >= p_max then return false; end if;
  insert into rate_hits (bucket, key) values (p_bucket, p_key);
  return true;
end $$;
-- Devuelve un intento que resultó correcto: solo quedan contados los que fallan.
create function public.rate_refund(p_bucket text, p_key text) returns void language sql security definer set search_path = public as $$
  delete from rate_hits where id = (select id from rate_hits where bucket = p_bucket and key = p_key order by at desc limit 1) $$;

-- ───────────── 3. Reservas y códigos ─────────────
alter function public.create_booking(jsonb) rename to create_booking_core;
alter function public.quote_booking(jsonb) rename to quote_booking_core;

-- Los cupones y gift cards solo se prueban a través del sitio, que cuenta los intentos fallidos.
create function public.guard_codes(p jsonb) returns void language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(nullif(trim(p->>'gift_card'), ''), nullif(trim(p->>'coupon'), '')) is not null
     and coalesce(current_setting('app.via_sitio', true), '') <> '1' and not has_perm('reservas.gestionar') then
    perform fail('Escribe el código en la página de reserva.');
  end if;
end $$;
create function public.quote_booking(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
begin perform guard_codes(p); return quote_booking_core(p); end $$;

create function public.create_booking(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_phone text := right(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g'), 8); v_idem uuid := (p->>'idempotency_key')::uuid;
begin
  perform guard_codes(p);
  if coalesce(p->>'source', 'web') = 'web' and (v_idem is null or not exists (select 1 from bookings where idempotency_key = v_idem)) then
    -- Además del tope por correo: por cuenta y por teléfono, para que cambiar el correo no sirva de nada.
    if auth.uid() is not null then
      perform pg_advisory_xact_lock(hashtextextended('reserva-cuenta:' || auth.uid(), 0));
      if (select count(*) from bookings where user_id = auth.uid() and source = 'web' and status = 'pendiente_pago' and expires_at > now()) >= 3 then
        perform fail('Tienes 3 reservas esperando pago. Completa o cancela alguna antes de crear otra.');
      end if;
    end if;
    if length(v_phone) = 8 then
      perform pg_advisory_xact_lock(hashtextextended('reserva-fono:' || v_phone, 0));
      if (select count(*) from bookings where source = 'web' and status = 'pendiente_pago' and expires_at > now()
            and right(regexp_replace(contact_phone, '\D', '', 'g'), 8) = v_phone) >= 5 then
        perform fail('Hay 5 reservas esperando pago con este teléfono. Completa o cancela alguna antes de crear otra.');
      end if;
    end if;
  end if;
  return create_booking_core(p);
end $$;

-- Puerta única del sitio: la usa solo el servidor, después de contar los intentos. Actúa con la identidad ya verificada de la persona.
create function public.web_call(p_fn text, p jsonb, p_user uuid default null, p_aal text default null) returns jsonb language plpgsql set search_path = public as $$
begin
  perform set_config('request.jwt.claims', case when p_user is null then '{"role":"anon"}' else jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', coalesce(p_aal, 'aal1'))::text end, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('app.via_sitio', '1', true);
  case p_fn
    when 'create_booking' then return create_booking(p);
    when 'quote_booking' then return quote_booking(p);
    when 'submit_contact' then perform submit_contact(p); return '{}';
    when 'submit_rental' then return to_jsonb(submit_rental(p));
    when 'join_waitlist' then perform join_waitlist((p->>'session')::uuid, p->>'name', p->>'email', p->>'phone', (p->>'people')::int); return '{}';
  end case;
end $$;

-- ───────────── 4. Permisos ─────────────
-- Se cierra todo y se vuelve a abrir solo lo necesario: las funciones nuevas nacen abiertas a cualquiera si no se revocan.
revoke all on public.rate_hits from anon, authenticated;
revoke execute on function public.rate_hit(text, text, int, int), public.rate_refund(text, text), public.web_call(text, jsonb, uuid, text), public.guard_codes(jsonb), public.guard_mfa_setting(),
  public.create_booking_core(jsonb), public.quote_booking_core(jsonb), public.schedule_cleanup(), public.staff_mfa_status(), public.staff_verified(),
  public.create_booking(jsonb), public.quote_booking(jsonb), public.save_season(jsonb), public.org_private(uuid), public.season_range(), public.gear_required(),
  public.submit_contact(jsonb), public.submit_rental(jsonb), public.join_waitlist(uuid, text, text, text, int) from public, anon, authenticated;
grant execute on function public.quote_booking(jsonb) to anon, authenticated;
grant execute on function public.create_booking(jsonb), public.save_season(jsonb), public.org_private(uuid), public.staff_mfa_status(), public.staff_verified() to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ───────────── 5. Velocidad ─────────────
-- Mismas reglas, pero cada consulta calcula el permiso una sola vez y no una vez por fila.
do $$
declare r record; v_re text := 'has_perm\((''[^'']+'')::text\)'; v_new text := '(select public.has_perm(\1::text))';
begin
  for r in select * from pg_policies where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') ~ v_re loop
    execute format('alter policy %I on public.%I', r.policyname, r.tablename)
      || coalesce(' using (' || regexp_replace(r.qual, v_re, v_new, 'g') || ')', '') || coalesce(' with check (' || regexp_replace(r.with_check, v_re, v_new, 'g') || ')', '');
  end loop;
end $$;
