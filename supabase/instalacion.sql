-- PRONATACIÓN: instalación completa en un proyecto NUEVO de Supabase.
-- Generado con "npm run db:bundle" a partir de supabase/migrations. No lo edites a mano.
-- Uso: Supabase → SQL Editor → pega todo este archivo → Run. Si algo falla, no queda nada a medias.
begin;
do $instalar$ begin
  if to_regclass('public.bookings') is not null then raise exception 'Este proyecto ya tiene Pronatación instalado. No se cambió nada.'; end if;
end $instalar$;

-- ═════════ 20270101000001_esquema.sql ═════════
-- PRONATACIÓN – PIONEROS LAUTARO · Esquema relacional
-- Moneda: CLP (enteros). Zona horaria operativa: America/Santiago.

create type public.app_role as enum ('superadmin','admin','recepcion','profesor','cliente','encargado_convenio');
create type public.booking_status as enum
  ('pendiente_pago','pendiente_validacion','comprobante_solicitado','confirmada','rechazada','expirada','cancelada');
create type public.plan_kind as enum ('pase','mensual','paquete','curso','evento');
create type public.session_status as enum ('programada','bloqueada','cancelada');

-- ───────────── Personas y permisos ─────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null default 'cliente',
  full_name text not null default '',
  email text not null,
  phone text, rut text, birthdate date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.profiles (lower(email));

create table public.role_permissions (
  role public.app_role not null,
  permission text not null,
  primary key (role, permission)
);

create table public.instructors (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  full_name text not null, email text, phone text, bio text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Alumnos: pertenecen a un apoderado (profiles). El propio titular también puede ser alumno.
create table public.students (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  full_name text not null check (length(full_name) between 3 and 120),
  birthdate date not null check (birthdate > '1900-01-01'),
  relationship text not null default 'hijo/a',
  notes text check (length(notes) <= 500),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.students (guardian_id);

-- ───────────── Catálogo ─────────────
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null, tagline text, description text,
  image text, color text not null default '#0077B6',
  min_age int, max_age int,
  requires_evaluation boolean not null default false,
  convenio_only boolean not null default false,
  bookable boolean not null default true,          -- falso: solo por solicitud (arriendo)
  enrollment_open boolean not null default true,   -- abrir / cerrar inscripciones por temporada
  is_public boolean not null default true,
  sort int not null default 0
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  code text not null unique,
  name text not null, description text, highlight text,
  kind public.plan_kind not null,
  price int not null check (price >= 0),
  weekdays int[] not null default '{1,2,3,4,5,6,7}', -- ISO: 1 = lunes … 7 = domingo
  choose_one_day boolean not null default false,     -- el cliente elige un único día de weekdays
  blocks_per_day int not null default 1 check (blocks_per_day in (1,2)),
  classes_count int check (classes_count > 0),
  convenio_only boolean not null default false,
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  check (kind <> 'paquete' or classes_count is not null)
);
create index on public.plans (activity_id);

-- Tarifas de arriendo de carriles (el catálogo diferencia 1 carril / desde 2 y 1 ó 2 veces por semana)
create table public.rental_rates (
  id uuid primary key default gen_random_uuid(),
  min_lanes int not null, max_lanes int,
  weekly_frequency int not null,
  price_per_lane int not null check (price_per_lane >= 0),
  unique (min_lanes, weekly_frequency)
);

create table public.lanes (
  id int primary key,
  name text not null,
  active boolean not null default true
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id),
  plan_id uuid not null references public.plans(id),
  name text not null, description text, level text,
  start_date date not null, end_date date not null,
  weekdays int[] not null, start_time time not null, end_time time not null,
  min_age int, max_age int,
  price int not null check (price >= 0),
  promo_price int check (promo_price >= 0), promo_until date,
  instructor_id uuid references public.instructors(id) on delete set null,
  enrollment_open boolean not null default false,
  created_at timestamptz not null default now(),
  check (end_date >= start_date), check (end_time > start_time)
);

-- ───────────── Horarios y sesiones ─────────────
-- schedules = plantilla semanal; sessions = ocurrencia concreta en una fecha.
create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  label text,
  weekdays int[] not null,
  on_holidays boolean not null default false, -- también se dicta en feriados (cualquier día)
  week_of_month int check (week_of_month between 1 and 5), -- 1 = primera ocurrencia del mes
  start_time time not null, end_time time not null,
  min_age int, max_age int,
  instructor_id uuid references public.instructors(id) on delete set null,
  valid_from date, valid_until date,
  active boolean not null default true,
  check (end_time > start_time)
);

create table public.schedule_lanes (
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  lane_id int not null references public.lanes(id),
  capacity int not null check (capacity > 0),
  instructor_id uuid references public.instructors(id) on delete set null,
  primary key (schedule_id, lane_id)
);

create table public.special_dates (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  kind text not null check (kind in ('feriado','cierre')),
  start_time time, end_time time, -- nulos = todo el día
  reason text not null,
  unique (date, kind, start_time)
);

create table public.rental_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  contact_name text not null, contact_email text not null, contact_phone text not null,
  organization_name text not null, group_type text,
  lanes_count int not null check (lanes_count between 1 and 6),
  people int not null check (people > 0),
  weekly_frequency int not null check (weekly_frequency between 1 and 7),
  weekdays int[] not null, start_time time not null,
  start_date date not null, message text,
  status text not null default 'pendiente' check (status in ('pendiente','aprobada','rechazada')),
  admin_notes text, booking_id uuid,
  created_at timestamptz not null default now()
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id),
  schedule_id uuid references public.schedules(id) on delete set null,
  course_id uuid references public.courses(id) on delete set null,
  rental_id uuid references public.rental_requests(id) on delete set null,
  date date not null, start_time time not null, end_time time not null,
  starts_at timestamptz not null, ends_at timestamptz not null,
  status public.session_status not null default 'programada',
  min_age int, max_age int,
  instructor_id uuid references public.instructors(id) on delete set null,
  is_manual boolean not null default false,
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);
create unique index sessions_schedule_date on public.sessions (schedule_id, date);
create unique index sessions_unique_slot on public.sessions (activity_id, date, start_time)
  where course_id is null and rental_id is null and status <> 'cancelada';
create index on public.sessions (date, activity_id);

-- Un carril físico no puede tener dos actividades cuyos horarios se crucen:
-- lo garantiza PostgreSQL con una restricción de exclusión, no la interfaz.
create table public.session_lanes (
  session_id uuid not null references public.sessions(id) on delete cascade,
  lane_id int not null references public.lanes(id),
  capacity int not null check (capacity > 0),
  instructor_id uuid references public.instructors(id) on delete set null,
  period tstzrange not null,
  active boolean not null default true,
  primary key (session_id, lane_id),
  constraint carril_sin_cruces exclude using gist
    (int4range(lane_id, lane_id, '[]') with &&, period with &&) where (active)
);

-- ───────────── Convenios ─────────────
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null, rut text, contact_name text, contact_email text, contact_phone text,
  join_code text not null unique,
  starts_on date not null, ends_on date,
  payroll_deduction boolean not null default false,
  active boolean not null default true,
  notes text, created_at timestamptz not null default now()
);
create table public.org_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  full_name text not null, email text not null, rut text,
  is_manager boolean not null default false,
  status text not null default 'pendiente' check (status in ('pendiente','validado','rechazado')),
  validated_by uuid references public.profiles(id), validated_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index on public.org_members (organization_id, lower(email));
create index on public.org_members (user_id);
create table public.org_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period date not null, amount int not null check (amount > 0),
  paid_on date not null, reference text, notes text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- ───────────── Promociones ─────────────
create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null, description text,
  code text, -- nulo = se aplica automáticamente
  type text not null check (type in ('porcentaje','monto_fijo','grupo_gratis')),
  value int not null default 0 check (value >= 0),
  group_size int check (group_size >= 2), -- grupo_gratis: de cada N personas, una gratis
  min_people int not null default 1,
  activity_ids uuid[], plan_ids uuid[],
  organization_id uuid references public.organizations(id) on delete cascade,
  starts_on date, ends_on date,
  max_uses int, max_uses_per_customer int,
  stackable boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (type <> 'porcentaje' or value between 1 and 100),
  check (type <> 'grupo_gratis' or group_size is not null)
);
create unique index on public.promotions (upper(code)) where code is not null;

create table public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  initial_amount int not null check (initial_amount > 0),
  balance int not null check (balance >= 0),
  buyer_name text, recipient_name text, recipient_email text, message text,
  expires_on date, active boolean not null default true,
  created_at timestamptz not null default now(),
  check (balance <= initial_amount)
);

-- ───────────── Reservas ─────────────
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  public_token uuid not null unique default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  student_id uuid references public.students(id) on delete set null,
  organization_id uuid references public.organizations(id) on delete set null,
  activity_id uuid not null references public.activities(id),
  plan_id uuid references public.plans(id),
  course_id uuid references public.courses(id),
  contact_name text not null, contact_email text not null, contact_phone text not null,
  participant_name text not null, participant_age int,
  people int not null check (people > 0),
  status public.booking_status not null default 'pendiente_pago',
  payment_method text not null default 'transferencia'
    check (payment_method in ('transferencia','planilla','efectivo','gift_card','cortesia','pasarela')),
  subtotal int not null, discount int not null default 0, gift_applied int not null default 0,
  gift_card_id uuid references public.gift_cards(id),
  total int not null check (total >= 0),
  expires_at timestamptz,
  period_start date not null, period_end date not null,
  start_time time, start_time_weekend time,
  source text not null default 'web' check (source in ('web','presencial','whatsapp','arriendo')),
  notes text, status_reason text,
  idempotency_key uuid unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index on public.bookings (status, expires_at);
create index on public.bookings (user_id);
create index on public.bookings (lower(contact_email));
create index on public.bookings (created_at);
alter table public.rental_requests add foreign key (booking_id) references public.bookings(id) on delete set null;

create table public.booking_sessions (
  booking_id uuid not null references public.bookings(id) on delete cascade,
  session_id uuid not null references public.sessions(id),
  lane_id int not null references public.lanes(id),
  people int not null check (people > 0),
  primary key (booking_id, session_id, lane_id)
);
create index on public.booking_sessions (session_id, lane_id);

create table public.booking_discounts (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  promotion_id uuid references public.promotions(id) on delete set null,
  description text not null, amount int not null check (amount > 0)
);
create index on public.booking_discounts (promotion_id);

create table public.gift_card_movements (
  id uuid primary key default gen_random_uuid(),
  gift_card_id uuid not null references public.gift_cards(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete set null,
  amount int not null, reason text not null,
  created_at timestamptz not null default now()
);

-- Preparado para pasarela: provider + provider_ref identifican el cobro externo.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  method text not null, provider text not null default 'manual', provider_ref text,
  amount int not null, verified_amount int,
  status text not null default 'en_revision'
    check (status in ('en_revision','aprobado','rechazado','comprobante_solicitado')),
  bank_reference text, reason text,
  reviewed_by uuid references public.profiles(id), reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.payments (booking_id);
create index on public.payments (lower(bank_reference));
create unique index on public.payments (provider, provider_ref) where provider_ref is not null;

create table public.payment_proofs (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  path text not null, mime text not null, size_bytes int not null,
  sha256 text not null, duplicate_of uuid references public.payment_proofs(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.payment_proofs (sha256);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  student_id uuid references public.students(id) on delete set null,
  plan_id uuid not null references public.plans(id),
  starts_on date not null, ends_on date not null,
  classes_total int not null,
  created_at timestamptz not null default now()
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  person_no int not null,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  unique (booking_id, person_no)
);
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  session_id uuid not null references public.sessions(id),
  method text not null default 'qr' check (method in ('qr','manual')),
  checked_by uuid references public.profiles(id) on delete set null,
  checked_at timestamptz not null default now(),
  unique (ticket_id, session_id) -- un ingreso por persona y sesión
);
create index on public.attendance (session_id);

create table public.evaluations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  preferred_date date, message text,
  status text not null default 'solicitada'
    check (status in ('solicitada','agendada','aprobada','no_aprobada','cancelada')),
  scheduled_at timestamptz, instructor_id uuid references public.instructors(id) on delete set null,
  can_float boolean, can_move boolean, is_autonomous boolean,
  result_notes text, created_at timestamptz not null default now()
);
create index on public.evaluations (student_id);

create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  name text not null, email text not null, phone text, people int not null default 1 check (people between 1 and 20),
  status text not null default 'esperando' check (status in ('esperando','notificado','cancelado')),
  created_at timestamptz not null default now(), notified_at timestamptz
);
create unique index on public.waitlist (session_id, lower(email));

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'email' check (channel in ('email','whatsapp')),
  recipient text not null, template text not null,
  payload jsonb not null default '{}',
  dedupe_key text unique,
  status text not null default 'pendiente' check (status in ('pendiente','enviando','enviada','fallida')),
  attempts int not null default 0, last_error text,
  created_at timestamptz not null default now(), sent_at timestamptz
);
create index on public.notifications (status, created_at);

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null, email text not null, phone text, subject text not null, message text not null,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.settings (
  key text primary key,
  value jsonb,            -- null = sin configurar
  label text not null, description text,
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid, actor_email text,
  table_name text not null, record_id text, action text not null,
  old_data jsonb, new_data jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log (created_at desc);

-- ═════════ 20270101000002_funciones.sql ═════════
-- Reglas de negocio. Toda escritura sensible (cupos, pagos, ingresos) pasa por estas
-- funciones transaccionales; el cliente web nunca escribe directo en esas tablas.
-- Los errores de negocio usan ERRCODE 'PN001' con un mensaje apto para mostrar al usuario.

create function public.fail(msg text) returns void language plpgsql as $$
begin raise exception '%', msg using errcode = 'PN001'; end $$;

create function public.today_cl() returns date language sql stable as
$$ select (now() at time zone 'America/Santiago')::date $$;

create function public.setting(p_key text) returns jsonb language sql stable security definer set search_path = public as
$$ select value from settings where key = p_key $$;

create function public.setting_int(p_key text) returns int language sql stable security definer set search_path = public as
$$ select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::int end from settings where key = p_key $$;

-- ───────────── Identidad y permisos ─────────────
create function public.my_role() returns public.app_role language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and active $$;

create function public.has_perm(p text) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(exists (
     select 1 from profiles pr left join role_permissions rp on rp.role = pr.role and rp.permission = p
     where pr.id = auth.uid() and pr.active and (pr.role = 'superadmin' or rp.permission is not null)), false) $$;

create function public.require_perm(p text) returns void language plpgsql stable security definer set search_path = public as $$
begin if not has_perm(p) then raise exception 'No tienes permiso para realizar esta acción.' using errcode = '42501'; end if; end $$;

create function public.manages_org(p_org uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from org_members m join profiles p on p.id = m.user_id
     where m.organization_id = p_org and m.user_id = auth.uid() and m.is_manager and m.status = 'validado' and p.active) $$;

-- Convenio vigente del usuario (o nulo)
create function public.active_org(p_user uuid) returns uuid language sql stable security definer set search_path = public as
$$ select o.id from org_members m join organizations o on o.id = m.organization_id
   where p_user is not null and m.user_id = p_user and m.status = 'validado' and o.active
     and o.starts_on <= today_cl() and (o.ends_on is null or o.ends_on >= today_cl())
   order by o.starts_on desc limit 1 $$;
create function public.my_active_org() returns uuid language sql stable security definer set search_path = public as
$$ select active_org(auth.uid()) $$;

create function public.teaches_booking(p_booking uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from booking_sessions bs
     join sessions s on s.id = bs.session_id
     join session_lanes sl on sl.session_id = bs.session_id and sl.lane_id = bs.lane_id
     join instructors i on i.id in (s.instructor_id, sl.instructor_id)
     where bs.booking_id = p_booking and i.profile_id = auth.uid()) $$;

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- El rol nunca se toma de los metadatos: los escribe el propio usuario al registrarse.
  insert into profiles (id, email, full_name, phone)
  values (new.id, new.email, coalesce(left(new.raw_user_meta_data->>'full_name', 120), ''), left(new.raw_user_meta_data->>'phone', 30));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.handle_user_email() returns trigger language plpgsql security definer set search_path = public as $$
begin update profiles set email = new.email where id = new.id; return new; end $$;
create trigger on_auth_user_email after update of email on auth.users for each row
  when (old.email is distinct from new.email) execute function public.handle_user_email();

-- Asocia a la cuenta las reservas hechas como invitado y las nóminas de convenio, solo si el correo está verificado.
create function public.link_my_records() returns void language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  select lower(email) into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then return; end if;
  update bookings set user_id = auth.uid() where user_id is null and lower(contact_email) = v_email;
  update memberships m set user_id = auth.uid() from bookings b
    where b.id = m.booking_id and m.user_id is null and b.user_id = auth.uid();
  update org_members set user_id = auth.uid() where user_id is null and lower(email) = v_email;
end $$;

-- ───────────── Calendario ─────────────
create function public.is_holiday(p date) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from special_dates where date = p and kind = 'feriado') $$;

create function public.session_times() returns trigger language plpgsql as $$
begin
  new.starts_at := (new.date + new.start_time) at time zone 'America/Santiago';
  new.ends_at   := (new.date + new.end_time)   at time zone 'America/Santiago';
  new.updated_at := now();
  return new;
end $$;
create trigger session_times before insert or update on public.sessions for each row execute function public.session_times();

create function public.session_lanes_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update session_lanes set period = tstzrange(new.starts_at, new.ends_at), active = (new.status <> 'cancelada')
  where session_id = new.id;
  return null;
end $$;
create trigger session_lanes_sync after update of date, start_time, end_time, status on public.sessions
  for each row execute function public.session_lanes_sync();

-- Una reserva ocupa cupo mientras esté viva; una retención vencida deja de ocupar en el mismo instante,
-- sin depender de ningún proceso programado.
create function public.is_occupying(st public.booking_status, exp timestamptz) returns boolean language sql stable as
$$ select st in ('confirmada','pendiente_validacion','comprobante_solicitado')
       or (st = 'pendiente_pago' and (exp is null or exp > now())) $$;

create function public.lane_taken(p_session uuid, p_lane int) returns int language sql stable security definer set search_path = public as
$$ select coalesce(sum(bs.people), 0)::int from booking_sessions bs join bookings b on b.id = bs.booking_id
   where bs.session_id = p_session and bs.lane_id = p_lane and is_occupying(b.status, b.expires_at) $$;

create function public.session_remaining(p_session uuid) returns int language sql stable security definer set search_path = public as
$$ select coalesce(sum(greatest(sl.capacity - lane_taken(sl.session_id, sl.lane_id), 0)), 0)::int
   from session_lanes sl join lanes l on l.id = sl.lane_id
   where sl.session_id = p_session and sl.active and l.active $$;

-- Carriles: la capacidad nunca puede quedar bajo lo ya inscrito.
create function public.session_lane_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare v_taken int; s sessions;
begin
  if tg_op = 'DELETE' then
    select * into s from sessions where id = old.session_id for update;
    if found and lane_taken(old.session_id, old.lane_id) > 0 then
      perform fail('El carril ' || old.lane_id || ' tiene personas inscritas: reubícalas antes de liberarlo.');
    end if;
    return old;
  end if;
  select * into s from sessions where id = new.session_id for update;
  new.period := tstzrange(s.starts_at, s.ends_at);
  new.active := s.status <> 'cancelada';
  if tg_op = 'UPDATE' then
    v_taken := lane_taken(old.session_id, old.lane_id);
    if v_taken > 0 and (new.lane_id <> old.lane_id or new.session_id <> old.session_id) then
      perform fail('El carril tiene personas inscritas: no se puede mover.');
    elsif new.capacity < v_taken then
      perform fail('Ya hay ' || v_taken || ' personas inscritas en este carril; la capacidad no puede ser menor.');
    end if;
  end if;
  return new;
end $$;
create trigger session_lane_guard before insert or update of capacity, lane_id, session_id or delete on public.session_lanes
  for each row execute function public.session_lane_guard();

create function public.touch_session() returns trigger language plpgsql security definer set search_path = public as $$
begin update sessions set updated_at = now() where id = coalesce(new.session_id, old.session_id); return null; end $$;
create trigger touch_session after insert or update or delete on public.session_lanes for each row execute function public.touch_session();

create function public.closure_covers(p_date date, p_start time, p_end time) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from special_dates where date = p_date and kind = 'cierre'
     and (start_time is null or (start_time < p_end and coalesce(end_time, '23:59') > p_start))) $$;

-- Materializa sesiones a partir de las plantillas. Es idempotente.
create function public.generate_sessions_internal(p_from date, p_to date, p_schedule uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; l record; v_id uuid; n int := 0; conflicts jsonb := '[]';
begin
  perform set_config('app.skip_audit', '1', true);
  for r in
    select sc.*, d::date as d from schedules sc join activities a on a.id = sc.activity_id
    cross join generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
    where sc.active and (p_schedule is null or sc.id = p_schedule)
      and (sc.valid_from is null or d::date >= sc.valid_from) and (sc.valid_until is null or d::date <= sc.valid_until)
      and case when is_holiday(d::date) then sc.on_holidays else extract(isodow from d)::int = any(sc.weekdays) end
      and (sc.week_of_month is null or ceil(extract(day from d) / 7.0) = sc.week_of_month)
      and not exists (select 1 from sessions x where x.schedule_id = sc.id and x.date = d::date)
    order by d, sc.start_time, a.sort
  loop
    begin
      insert into sessions (activity_id, schedule_id, course_id, date, start_time, end_time, starts_at, ends_at, status, min_age, max_age, instructor_id)
      values (r.activity_id, r.id, r.course_id, r.d, r.start_time, r.end_time, now(), now(),
              case when closure_covers(r.d, r.start_time, r.end_time) then 'bloqueada' else 'programada' end::session_status,
              r.min_age, r.max_age, r.instructor_id)
      returning id into v_id;
      n := n + 1;
    exception when unique_violation then
      conflicts := conflicts || jsonb_build_object('date', r.d, 'time', r.start_time, 'reason', 'Ya existe una sesión de la misma actividad a esa hora');
      continue;
    end;
    for l in select * from schedule_lanes where schedule_id = r.id loop
      begin
        insert into session_lanes (session_id, lane_id, capacity, instructor_id, period)
        values (v_id, l.lane_id, l.capacity, l.instructor_id, 'empty');
      exception when exclusion_violation then
        conflicts := conflicts || jsonb_build_object('date', r.d, 'time', r.start_time, 'lane', l.lane_id, 'reason', 'Carril ocupado por otra actividad');
      end;
    end loop;
  end loop;
  return jsonb_build_object('created', n, 'conflicts', conflicts);
end $$;

create function public.generate_sessions(p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform require_perm('catalogo.gestionar');
  if p_to < p_from or p_to - p_from > 370 then perform fail('Selecciona un rango de hasta 12 meses.'); end if;
  return generate_sessions_internal(greatest(p_from, today_cl()), p_to);
end $$;

-- Reaplica una plantilla a las sesiones futuras SIN reservas; las que tienen reservas no se tocan y se informan.
create function public.sync_schedule(p_schedule uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_to date; v_kept int; res jsonb;
begin
  perform require_perm('catalogo.gestionar');
  perform set_config('app.skip_audit', '1', true);
  select max(date) into v_to from sessions;
  delete from sessions s where s.schedule_id = p_schedule and s.date > today_cl() and not s.is_manual
    and not exists (select 1 from booking_sessions b where b.session_id = s.id)
    and not exists (select 1 from waitlist w where w.session_id = s.id);
  select count(*) into v_kept from sessions where schedule_id = p_schedule and date > today_cl();
  res := generate_sessions_internal(today_cl() + 1, coalesce(v_to, today_cl() + 120), p_schedule);
  return res || jsonb_build_object('kept', v_kept);
end $$;

-- Disponibilidad pública: solo agregados, nunca datos de personas.
create function public.get_availability(p_from date, p_to date, p_activity uuid default null, p_course uuid default null)
returns table (session_id uuid, activity_id uuid, date date, start_time time, end_time time,
               capacity int, remaining int, state text, min_age int, max_age int)
language sql stable security definer set search_path = public as $$
  with s as (
    select s.*, a.enrollment_open,
      (select sum(sl.capacity)::int from session_lanes sl join lanes l on l.id = sl.lane_id where sl.session_id = s.id and sl.active and l.active) cap,
      session_remaining(s.id) rem
    from sessions s join activities a on a.id = s.activity_id
    where s.date between greatest(p_from, today_cl()) and least(p_to, p_from + 62)
      and s.status <> 'cancelada' and s.rental_id is null
      and (p_activity is null or s.activity_id = p_activity)
      and case when p_course is null then s.course_id is null else s.course_id = p_course end
      and (not a.convenio_only or my_active_org() is not null or has_perm('reservas.gestionar')))
  select id, s.activity_id, s.date, s.start_time, s.end_time, coalesce(cap, 0), rem,
    case when status = 'bloqueada' or starts_at <= now() or not enrollment_open then 'cerrado'
         when cap is null then 'sin_configurar'
         when rem = 0 then 'agotado'
         when rem <= coalesce(setting_int('last_spots_threshold'), 3) then 'ultimos'
         else 'disponible' end,
    s.min_age, s.max_age
  from s order by s.date, s.start_time $$;

-- ───────────── Resolución de un plan a sesiones concretas ─────────────
create function public.resolve_sessions(p_plan public.plans, p_course uuid, p_date date, p_time time, p_time_weekend time, p_age int)
returns table (session_id uuid, date date, start_time time, end_time time, problem text)
language plpgsql stable security definer set search_path = public as $$
declare d date; v_to date; v_days int[]; v_time time; s sessions; s2 sessions; v_gap int; n int := 0; v_max date;
begin
  if p_plan.kind = 'curso' then
    if p_course is null then perform fail('Selecciona un curso.'); end if;
    return query select x.id, x.date, x.start_time, x.end_time,
        case when x.starts_at <= now() then 'El curso ya comenzó' when x.status <> 'programada' then 'Sesión suspendida' end
      from sessions x where x.course_id = p_course and x.status <> 'cancelada' order by x.date;
    return;
  end if;
  if p_date is null or p_time is null then perform fail('Selecciona una fecha y un horario.'); end if;
  if p_date < today_cl() then perform fail('La fecha seleccionada ya pasó.'); end if;
  if p_plan.blocks_per_day = 2 then
    v_gap := setting_int('double_block_max_gap_minutes');
    if v_gap is null then perform fail('La modalidad de 2 horas aún no está habilitada para reserva en línea. Escríbenos por WhatsApp.'); end if;
  end if;

  v_days := case when p_plan.kind in ('pase','evento') or p_plan.choose_one_day then array[extract(isodow from p_date)::int] else p_plan.weekdays end;
  if p_plan.choose_one_day and not v_days <@ p_plan.weekdays then perform fail('Este plan no contempla ese día de la semana.'); end if;
  v_to := case p_plan.kind when 'mensual' then (p_date + interval '1 month')::date - 1 when 'paquete' then p_date + 90 else p_date end;
  select max(x.date) into v_max from sessions x where x.activity_id = p_plan.activity_id and x.course_id is null and x.rental_id is null;
  if p_plan.kind = 'mensual' and (v_max is null or v_max < v_to - 7) then
    perform fail('La agenda de esas fechas todavía no está publicada. Elige una fecha de inicio más cercana.');
  end if;

  d := p_date;
  while d <= v_to loop
    if extract(isodow from d)::int = any(v_days) then
      v_time := case when p_time_weekend is not null and (extract(isodow from d) >= 6 or is_holiday(d)) then p_time_weekend else p_time end;
      select x.* into s from sessions x where x.activity_id = p_plan.activity_id and x.date = d and x.start_time = v_time
        and x.course_id is null and x.rental_id is null and x.status <> 'cancelada'
        and (p_age is null or ((x.min_age is null or p_age >= x.min_age) and (x.max_age is null or p_age <= x.max_age)));
      if not found or s.status = 'bloqueada' then
        if p_plan.kind <> 'paquete' and d <= v_max then
          return query select null::uuid, d, v_time, null::time, case when is_holiday(d) then 'Feriado: sin sesión en ese horario' else 'Sin sesión programada' end;
        end if;
      else
        s2 := null;
        if p_plan.blocks_per_day = 2 then
          select x.* into s2 from sessions x where x.activity_id = p_plan.activity_id and x.date = d and x.course_id is null and x.rental_id is null
            and x.status = 'programada' and x.start_time >= s.end_time and x.start_time <= s.end_time + make_interval(mins => v_gap)
            order by x.start_time limit 1;
          if s2.id is null then
            return query select null::uuid, d, v_time, null::time, 'No hay un segundo bloque continuo en ese horario'::text;
            d := d + 1; continue;
          end if;
        end if;
        return query select s.id, s.date, s.start_time, s.end_time, case when s.starts_at <= now() then 'El horario ya comenzó' end;
        if s2.id is not null then return query select s2.id, s2.date, s2.start_time, s2.end_time, null::text; end if;
        n := n + 1;
        if p_plan.kind = 'paquete' and n >= p_plan.classes_count then return; end if;
      end if;
    end if;
    d := d + 1;
  end loop;
  if p_plan.kind = 'paquete' and n < p_plan.classes_count then
    perform fail('No hay suficientes clases programadas en ese horario para completar el plan (' || n || ' de ' || p_plan.classes_count || ').');
  end if;
end $$;

-- Valida que el solicitante pueda contratar el plan. Devuelve la organización si aplica convenio.
create function public.check_eligibility(p_plan public.plans, p_student uuid, p_staff boolean, p_age int)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare a activities; v_org uuid; v_uid uuid := auth.uid(); v_eval text;
begin
  select * into a from activities where id = p_plan.activity_id;
  if not p_plan.active or not a.bookable then perform fail('Este plan no está disponible.'); end if;
  if not a.enrollment_open and not p_staff then perform fail('Las inscripciones de esta actividad están cerradas por temporada.'); end if;
  v_org := active_org(v_uid);
  if (p_plan.convenio_only or a.convenio_only) and v_org is null and not p_staff then
    perform fail('Este plan es exclusivo para trabajadores con convenio validado.');
  end if;
  if not p_staff then
    if p_student is not null and not exists (select 1 from students where id = p_student and guardian_id = v_uid and active) then
      perform fail('El alumno no pertenece a tu cuenta.');
    end if;
    if a.requires_evaluation then
      if v_uid is null then perform fail('Para inscribirte en esta actividad necesitas una cuenta y una evaluación aprobada.'); end if;
      if p_student is null then perform fail('Selecciona al alumno que se inscribirá.'); end if;
      select status into v_eval from evaluations where student_id = p_student and status in ('aprobada','no_aprobada') order by created_at desc limit 1;
      if v_eval is distinct from 'aprobada' then perform fail('El alumno necesita una evaluación previa aprobada antes de contratar este plan.'); end if;
    end if;
    if p_age is not null and ((a.min_age is not null and p_age < a.min_age) or (a.max_age is not null and p_age > a.max_age)) then
      perform fail('La edad del participante no corresponde a esta actividad.');
    end if;
  end if;
  return case when p_plan.convenio_only or a.convenio_only then v_org end;
end $$;

-- Descuentos: el mejor individual, o la suma de los compatibles entre sí (stackable), lo que más convenga al cliente.
create function public.compute_discounts(p_plan public.plans, p_unit int, p_people int, p_coupon text, p_email text, p_org uuid, p_lock boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare pr promotions; v_sub int := p_unit * p_people; v_amt int; v_uses int; v_mine int;
  best jsonb; best_amt int := 0; stack jsonb := '[]'; stack_amt int := 0; found_coupon boolean := false; item jsonb;
begin
  for pr in select * from promotions where active
      and (starts_on is null or starts_on <= today_cl()) and (ends_on is null or ends_on >= today_cl())
      and (code is null or upper(code) = upper(nullif(trim(p_coupon), '')))
      order by id
  loop
    if pr.code is not null then found_coupon := true; end if;
    if p_lock and (pr.max_uses is not null or pr.max_uses_per_customer is not null) then perform 1 from promotions where id = pr.id for update; end if;
    select count(distinct b.id), count(distinct b.id) filter (where lower(b.contact_email) = lower(p_email))
      into v_uses, v_mine from booking_discounts d join bookings b on b.id = d.booking_id
      where d.promotion_id = pr.id and is_occupying(b.status, b.expires_at);
    if (pr.activity_ids is not null and not p_plan.activity_id = any(pr.activity_ids))
      or (pr.plan_ids is not null and not p_plan.id = any(pr.plan_ids))
      or (pr.organization_id is not null and pr.organization_id is distinct from active_org(auth.uid()))
      or p_people < pr.min_people
      or (pr.max_uses is not null and v_uses >= pr.max_uses)
      or (pr.max_uses_per_customer is not null and p_email is not null and v_mine >= pr.max_uses_per_customer)
    then
      if pr.code is not null then perform fail('El cupón no aplica a esta reserva o ya alcanzó su límite de usos.'); end if;
      continue;
    end if;
    v_amt := least(v_sub, case pr.type when 'porcentaje' then round(v_sub * pr.value / 100.0)::int when 'monto_fijo' then pr.value
                    else (p_people / pr.group_size) * p_unit end);
    if v_amt <= 0 then continue; end if;
    item := jsonb_build_object('promotion_id', pr.id, 'description', pr.name, 'amount', v_amt);
    if v_amt > best_amt then best := item; best_amt := v_amt; end if;
    if pr.stackable then
      v_amt := least(v_amt, v_sub - stack_amt);
      if v_amt > 0 then stack := stack || jsonb_set(item, '{amount}', to_jsonb(v_amt)); stack_amt := stack_amt + v_amt; end if;
    end if;
  end loop;
  if nullif(trim(p_coupon), '') is not null and not found_coupon then perform fail('El cupón no existe o está vencido.'); end if;
  if stack_amt >= best_amt then return stack; end if;
  return jsonb_build_array(best);
end $$;

create function public.unit_price(p_plan public.plans, p_course uuid) returns int language sql stable security definer set search_path = public as
$$ select coalesce((select case when promo_price is not null and (promo_until is null or promo_until >= today_cl()) then promo_price else price end
                    from courses where id = p_course and plan_id = p_plan.id), p_plan.price) $$;

-- Cotización previa: no bloquea ni escribe.
create function public.quote_booking(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare pl plans; v_people int := coalesce((p->>'people')::int, 1); v_disc jsonb; v_sum int; v_unit int; v_list jsonb; v_gift int := 0; v_total int; v_ok boolean; v_n int;
begin
  select * into pl from plans where id = (p->>'plan_id')::uuid;
  if not found then perform fail('El plan no existe.'); end if;
  if pl.convenio_only and my_active_org() is null and not has_perm('reservas.gestionar') then perform fail('El plan no existe.'); end if;
  if v_people not between 1 and coalesce(setting_int('max_people_per_booking'), 10) then perform fail('Cantidad de personas no permitida.'); end if;
  select jsonb_agg(jsonb_build_object('session_id', r.session_id, 'date', r.date, 'start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'),
           'problem', r.problem, 'remaining', case when r.session_id is not null then session_remaining(r.session_id) end) order by r.date, r.start_time),
         bool_and(r.session_id is null or (r.problem is null and session_remaining(r.session_id) >= v_people)), count(r.session_id)
    into v_list, v_ok, v_n
    from resolve_sessions(pl, (p->>'course_id')::uuid, (p->>'date')::date, (p->>'time')::time, (p->>'time_weekend')::time, (p->>'age')::int) r;
  v_unit := unit_price(pl, (p->>'course_id')::uuid);
  v_disc := compute_discounts(pl, v_unit, v_people, p->>'coupon', p->>'email', null);
  select coalesce(sum((x->>'amount')::int), 0) into v_sum from jsonb_array_elements(v_disc) x;
  v_total := v_unit * v_people - v_sum;
  if nullif(trim(p->>'gift_card'), '') is not null then
    select least(balance, v_total) into v_gift from gift_cards where code = upper(trim(p->>'gift_card')) and active and (expires_on is null or expires_on >= today_cl());
    if coalesce(v_gift, 0) = 0 and v_total > 0 then perform fail('La gift card no es válida o no tiene saldo.'); end if;
  end if;
  return jsonb_build_object('sessions', coalesce(v_list, '[]'), 'available', coalesce(v_ok, false) and v_n > 0, 'unit', v_unit,
    'subtotal', v_unit * v_people, 'discounts', v_disc, 'gift', coalesce(v_gift, 0), 'total', v_total - coalesce(v_gift, 0));
end $$;

create function public.notify(p_to text, p_template text, p_payload jsonb, p_dedupe text default null) returns void
language sql security definer set search_path = public as
$$ insert into notifications (recipient, template, payload, dedupe_key) values (p_to, p_template, p_payload, p_dedupe) on conflict (dedupe_key) do nothing $$;

create function public.booking_payload(p uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', b.code, 'token', b.public_token, 'name', b.contact_name, 'activity', a.name, 'plan', coalesce(c.name, pl.name),
    'total', b.total, 'people', b.people, 'expires_at', b.expires_at, 'reason', b.status_reason,
    'date', (select min(s.starts_at) from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id))
  from bookings b join activities a on a.id = b.activity_id left join plans pl on pl.id = b.plan_id left join courses c on c.id = b.course_id where b.id = p $$;

-- Reparte personas en los carriles de cada sesión. Exige que las sesiones YA estén bloqueadas (for update).
create function public.allocate(p_booking uuid, p_session uuid, p_people int) returns void
language plpgsql security definer set search_path = public as $$
declare l record; v_left int := p_people; v_free int; s sessions;
begin
  select * into s from sessions where id = p_session;
  if s.status <> 'programada' then perform fail('La sesión del ' || to_char(s.date, 'DD-MM-YYYY') || ' no está disponible.'); end if;
  if session_remaining(p_session) < p_people then
    perform fail('Sin cupos suficientes el ' || to_char(s.date, 'DD-MM-YYYY') || ' a las ' || to_char(s.start_time, 'HH24:MI') || '. Elige otro horario.');
  end if;
  -- Primero intenta mantener al grupo junto en un carril; si no cabe, lo reparte.
  for l in select sl.lane_id, sl.capacity - lane_taken(p_session, sl.lane_id) free from session_lanes sl join lanes n on n.id = sl.lane_id
           where sl.session_id = p_session and sl.active and n.active
           order by (sl.capacity - lane_taken(p_session, sl.lane_id) >= p_people) desc, sl.lane_id loop
    exit when v_left = 0;
    v_free := least(l.free, v_left);
    if v_free > 0 then
      insert into booking_sessions values (p_booking, p_session, l.lane_id, v_free);
      v_left := v_left - v_free;
    end if;
  end loop;
  if v_left > 0 then perform fail('Sin cupos suficientes.'); end if;
end $$;

create function public.touch_sessions_of(p_booking uuid) returns void language sql security definer set search_path = public as
$$ update sessions set updated_at = now() where id in (select session_id from booking_sessions where booking_id = p_booking) $$;

create function public.notify_waitlist(p_booking uuid) returns void language plpgsql security definer set search_path = public as $$
declare r record; v_free int; w record;
begin
  for r in select distinct s.id, s.date, s.start_time, a.name activity, a.slug from booking_sessions bs join sessions s on s.id = bs.session_id
           join activities a on a.id = s.activity_id where bs.booking_id = p_booking and s.starts_at > now() loop
    v_free := session_remaining(r.id);
    for w in select * from waitlist where session_id = r.id and status = 'esperando' order by created_at for update skip locked loop
      exit when v_free <= 0;
      if w.people <= v_free then
        perform notify(w.email, 'cupo_disponible', jsonb_build_object('name', w.name, 'activity', r.activity, 'slug', r.slug, 'day', r.date, 'time', to_char(r.start_time, 'HH24:MI')));
        update waitlist set status = 'notificado', notified_at = now() where id = w.id;
        v_free := v_free - w.people;
      end if;
    end loop;
  end loop;
end $$;

-- Libera todo lo que retenía una reserva (gift card, lista de espera, tiempo real).
create function public.release_booking(p uuid) returns void language plpgsql security definer set search_path = public as $$
declare b bookings;
begin
  select * into b from bookings where id = p;
  if b.gift_applied > 0 and b.gift_card_id is not null
     and (select coalesce(sum(amount), 0) from gift_card_movements where booking_id = p) < 0 then
    update gift_cards set balance = balance + b.gift_applied where id = b.gift_card_id;
    insert into gift_card_movements (gift_card_id, booking_id, amount, reason) values (b.gift_card_id, p, b.gift_applied, 'Reverso por ' || b.status);
  end if;
  perform touch_sessions_of(p);
  perform notify_waitlist(p);
end $$;

create function public.expire_holds() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from bookings where status = 'pendiente_pago' and expires_at <= now() for update skip locked loop
    update bookings set status = 'expirada', status_reason = 'No se recibió comprobante dentro del plazo' where id = r.id;
    perform release_booking(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.confirm_booking_internal(p uuid) returns void language plpgsql security definer set search_path = public as $$
declare b bookings; pl plans;
begin
  update bookings set status = 'confirmada', confirmed_at = now(), expires_at = null, status_reason = null where id = p returning * into b;
  insert into tickets (booking_id, person_no) select p, g from generate_series(1, b.people) g on conflict do nothing;
  select * into pl from plans where id = b.plan_id;
  if pl.kind in ('mensual','paquete','curso') then
    insert into memberships (booking_id, user_id, student_id, plan_id, starts_on, ends_on, classes_total)
    values (p, b.user_id, b.student_id, b.plan_id, b.period_start, b.period_end,
      (select count(distinct session_id) from booking_sessions where booking_id = p)) on conflict (booking_id) do nothing;
  end if;
  perform notify(b.contact_email, 'pago_aprobado', booking_payload(p));
end $$;

create function public.new_booking_code() returns text language plpgsql volatile security definer set search_path = public as $$
declare c text; abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; h text;
begin
  loop
    h := replace(gen_random_uuid()::text, '-', ''); c := 'PN-';
    for i in 0..5 loop c := c || substr(abc, 1 + (('x' || substr(h, 1 + i * 2, 2))::bit(8)::int % 31), 1); end loop;
    exit when not exists (select 1 from bookings where code = c);
  end loop;
  return c;
end $$;

-- ───────────── CREAR RESERVA (transacción crítica) ─────────────
create function public.create_booking(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pl plans; v_staff boolean := coalesce(p->>'source', 'web') <> 'web'; v_people int := coalesce((p->>'people')::int, 1);
  v_email text := lower(trim(p->>'email')); v_name text := trim(p->>'name'); v_phone text := trim(p->>'phone');
  v_part text; v_age int := (p->>'age')::int; v_student students; v_org uuid; v_ids uuid[]; v_first date; v_last date;
  v_unit int; v_disc jsonb; v_sum int; v_total int; v_gc gift_cards; v_gift int := 0; v_method text := coalesce(p->>'payment_method', 'transferencia');
  b bookings; v_id uuid; r record; v_hold int; v_idem uuid := (p->>'idempotency_key')::uuid; v_bad record;
begin
  if v_staff then perform require_perm('reservas.gestionar'); end if;
  if length(coalesce(v_name, '')) not between 3 and 120 then perform fail('Ingresa el nombre completo.'); end if;
  if coalesce(v_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 160 then perform fail('Ingresa un correo válido.'); end if;
  if length(regexp_replace(coalesce(v_phone, ''), '\D', '', 'g')) not between 8 and 15 then perform fail('Ingresa un teléfono válido.'); end if;
  if v_people not between 1 and coalesce(setting_int('max_people_per_booking'), 10) then perform fail('Cantidad de personas no permitida.'); end if;

  -- Serializa intentos del mismo cliente: evita dobles clics y reservas duplicadas simultáneas.
  perform pg_advisory_xact_lock(hashtextextended('reserva:' || v_email, 0));
  if v_idem is not null then
    select * into b from bookings where idempotency_key = v_idem;
    if found then return jsonb_build_object('token', b.public_token, 'code', b.code, 'status', b.status, 'id', b.id); end if;
  end if;
  perform expire_holds();

  select * into pl from plans where id = (p->>'plan_id')::uuid;
  if not found then perform fail('El plan no existe.'); end if;
  if (p->>'student_id') is not null then
    select * into v_student from students where id = (p->>'student_id')::uuid;
    v_age := extract(year from age(today_cl(), v_student.birthdate))::int;
    v_people := 1;
  end if;
  v_org := check_eligibility(pl, v_student.id, v_staff, v_age);
  if v_org is not null and v_people > 1 then perform fail('El beneficio de convenio es personal: una persona por reserva.'); end if;
  if pl.kind = 'curso' and not v_staff and not coalesce((select enrollment_open from courses where id = (p->>'course_id')::uuid and plan_id = pl.id), false) then
    perform fail('Las inscripciones de este curso están cerradas.');
  end if;
  if not v_staff and pl.kind <> 'curso' and (p->>'date')::date > today_cl() + coalesce(setting_int('booking_horizon_days'), 30) then
    perform fail('Todavía no se puede reservar con tanta anticipación.');
  end if;
  v_part := coalesce(v_student.full_name, nullif(trim(p->>'participant_name'), ''), v_name);
  if not v_staff and (select count(*) from bookings where lower(contact_email) = v_email and status = 'pendiente_pago' and expires_at > now()) >= 3 then
    perform fail('Tienes 3 reservas esperando pago. Completa o cancela alguna antes de crear otra.');
  end if;

  -- Resolver, validar y BLOQUEAR todas las sesiones en orden estable (evita interbloqueos).
  select array_agg(x.session_id order by x.session_id) filter (where x.session_id is not null), min(x.date), max(x.date)
    into v_ids, v_first, v_last
    from resolve_sessions(pl, (p->>'course_id')::uuid, (p->>'date')::date, (p->>'time')::time, (p->>'time_weekend')::time, v_age) x;
  if v_ids is null then perform fail('No hay sesiones disponibles para esa selección.'); end if;
  select * into v_bad from resolve_sessions(pl, (p->>'course_id')::uuid, (p->>'date')::date, (p->>'time')::time, (p->>'time_weekend')::time, v_age) x
    where x.problem is not null and (x.session_id is not null or pl.kind in ('pase','evento')) limit 1;
  if found and not (v_staff and v_bad.session_id is not null) then perform fail(v_bad.problem || '.'); end if;
  perform 1 from sessions where id = any(v_ids) order by id for update;

  select s.date, s.start_time into r from booking_sessions bs join bookings x on x.id = bs.booking_id join sessions s on s.id = bs.session_id
    where bs.session_id = any(v_ids) and lower(x.contact_email) = v_email and lower(x.participant_name) = lower(v_part) and is_occupying(x.status, x.expires_at) limit 1;
  if found then perform fail(v_part || ' ya tiene una reserva el ' || to_char(r.date, 'DD-MM-YYYY') || ' a las ' || to_char(r.start_time, 'HH24:MI') || '.'); end if;

  v_unit := unit_price(pl, (p->>'course_id')::uuid);
  v_disc := compute_discounts(pl, v_unit, v_people, p->>'coupon', v_email, v_org, true);
  select coalesce(sum((x->>'amount')::int), 0) into v_sum from jsonb_array_elements(v_disc) x;
  v_total := v_unit * v_people - v_sum;
  if nullif(trim(p->>'gift_card'), '') is not null and v_total > 0 then
    select * into v_gc from gift_cards where code = upper(trim(p->>'gift_card')) and active and (expires_on is null or expires_on >= today_cl()) for update;
    if not found or v_gc.balance = 0 then perform fail('La gift card no es válida o no tiene saldo.'); end if;
    v_gift := least(v_gc.balance, v_total);
    v_total := v_total - v_gift;
  end if;

  if v_total = 0 then v_method := case when v_gift > 0 then 'gift_card' else 'cortesia' end;
  elsif v_method = 'planilla' then
    if v_org is null or not (select payroll_deduction from organizations where id = v_org) then perform fail('El descuento por planilla no está habilitado para tu convenio.'); end if;
  elsif v_method = 'efectivo' and not v_staff then perform fail('Medio de pago no disponible.');
  elsif v_method not in ('transferencia','efectivo') then perform fail('Medio de pago no disponible.');
  end if;
  if v_method = 'transferencia' and not v_staff and coalesce(setting('bank')->>'account_number', '') = '' then
    perform fail('El pago por transferencia aún no está habilitado. Escríbenos por WhatsApp para coordinar tu reserva.');
  end if;
  v_hold := coalesce(case when v_staff then (p->>'hold_minutes')::int end, setting_int('hold_minutes'), 15);

  insert into bookings (code, user_id, student_id, organization_id, activity_id, plan_id, course_id, contact_name, contact_email, contact_phone,
      participant_name, participant_age, people, payment_method, subtotal, discount, gift_applied, gift_card_id, total, expires_at,
      period_start, period_end, start_time, start_time_weekend, source, notes, idempotency_key, created_by)
  values (new_booking_code(), case when v_staff then (select id from profiles where lower(email) = v_email limit 1) else auth.uid() end,
      v_student.id, v_org, pl.activity_id, pl.id, (p->>'course_id')::uuid, v_name, v_email, v_phone, v_part, v_age, v_people, v_method,
      v_unit * v_people, v_sum, v_gift, case when v_gift > 0 then v_gc.id end, v_total,
      case when v_method = 'planilla' then null else now() + make_interval(mins => least(v_hold, 4320)) end,
      case when pl.kind = 'mensual' then (p->>'date')::date else v_first end,
      case when pl.kind = 'mensual' then ((p->>'date')::date + interval '1 month')::date - 1 else v_last end,
      (p->>'time')::time, (p->>'time_weekend')::time, coalesce(p->>'source', 'web'), left(p->>'notes', 500), v_idem, auth.uid())
  returning * into b;
  foreach v_id in array v_ids loop perform allocate(b.id, v_id, v_people); end loop;
  insert into booking_discounts (booking_id, promotion_id, description, amount)
    select b.id, (x->>'promotion_id')::uuid, x->>'description', (x->>'amount')::int from jsonb_array_elements(v_disc) x;
  if v_gift > 0 then
    update gift_cards set balance = balance - v_gift where id = v_gc.id;
    insert into gift_card_movements (gift_card_id, booking_id, amount, reason) values (v_gc.id, b.id, -v_gift, 'Uso en reserva ' || b.code);
  end if;
  perform touch_sessions_of(b.id);

  if v_total = 0 then
    insert into payments (booking_id, method, amount, verified_amount, status, reviewed_at) values (b.id, v_method, 0, 0, 'aprobado', now());
    perform confirm_booking_internal(b.id);
  elsif v_method = 'planilla' then
    update bookings set status = 'pendiente_validacion' where id = b.id;
    insert into payments (booking_id, method, amount) values (b.id, 'planilla', v_total);
    perform notify(v_email, 'reserva_creada', booking_payload(b.id));
  else
    perform notify(v_email, 'reserva_creada', booking_payload(b.id));
    if v_staff and coalesce((p->>'confirm')::boolean, false) then
      perform review_payment(b.id, 'aprobar', v_total, p->>'reference', null, false, v_method);
    end if;
  end if;
  select * into b from bookings where id = b.id;
  return jsonb_build_object('token', b.public_token, 'code', b.code, 'status', b.status, 'id', b.id);
end $$;

-- Solo la llama el servidor (service_role) después de validar el archivo y guardarlo en el bucket privado.
create function public.submit_proof(p_token uuid, p_path text, p_mime text, p_size int, p_sha256 text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings; v_pay uuid; v_dup uuid;
begin
  select * into b from bookings where public_token = p_token for update;
  if not found then perform fail('La reserva no existe.'); end if;
  if b.status = 'pendiente_pago' and b.expires_at is not null and b.expires_at <= now() then
    perform fail('El plazo para enviar el comprobante venció y los cupos fueron liberados.');
  elsif b.status not in ('pendiente_pago','comprobante_solicitado') then
    perform fail('Esta reserva no está esperando un comprobante.');
  end if;
  select id into v_dup from payment_proofs where sha256 = p_sha256 order by created_at limit 1;
  select id into v_pay from payments where booking_id = b.id and status = 'comprobante_solicitado' order by created_at desc limit 1;
  if v_pay is null then
    insert into payments (booking_id, method, amount) values (b.id, 'transferencia', b.total) returning id into v_pay;
  else
    update payments set status = 'en_revision', reason = null where id = v_pay;
  end if;
  insert into payment_proofs (payment_id, booking_id, path, mime, size_bytes, sha256, duplicate_of) values (v_pay, b.id, p_path, p_mime, p_size, p_sha256, v_dup);
  update bookings set status = 'pendiente_validacion', expires_at = null, status_reason = null where id = b.id;
  perform touch_sessions_of(b.id);
  perform notify(b.contact_email, 'comprobante_recibido', booking_payload(b.id));
  return jsonb_build_object('ok', true);
end $$;

create function public.review_payment(p_booking uuid, p_action text, p_amount int default null, p_reference text default null,
  p_reason text default null, p_force boolean default false, p_method text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings; pay payments; v_ref text := nullif(trim(p_reference), ''); v_org_ok boolean;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then perform fail('La reserva no existe.'); end if;
  v_org_ok := b.payment_method = 'planilla' and b.organization_id is not null and manages_org(b.organization_id);
  if not v_org_ok then perform require_perm('pagos.aprobar'); end if;
  if b.status = 'pendiente_pago' and b.expires_at is not null and b.expires_at <= now() then perform fail('La reserva ya expiró; sus cupos fueron liberados.'); end if;
  if b.status not in ('pendiente_validacion','comprobante_solicitado','pendiente_pago') then perform fail('La reserva no tiene un pago por revisar.'); end if;
  select * into pay from payments where booking_id = b.id and status in ('en_revision','comprobante_solicitado') order by created_at desc limit 1;

  if p_action = 'aprobar' then
    if p_amount is null or p_amount < b.total then
      perform fail('El monto verificado debe cubrir el total de la reserva ($' || replace(to_char(b.total, 'FM999,999,999'), ',', '.') || ').');
    end if;
    if coalesce(p_method, b.payment_method) = 'transferencia' and v_ref is null then perform fail('Registra la referencia bancaria.'); end if;
    if v_ref is not null and not p_force and exists (select 1 from payments where lower(bank_reference) = lower(v_ref) and status = 'aprobado' and booking_id <> b.id) then
      perform fail('Esa referencia bancaria ya fue usada en otro pago aprobado. Revisa si es un comprobante duplicado.');
    end if;
    if pay.id is null then insert into payments (booking_id, method, amount) values (b.id, coalesce(p_method, b.payment_method), b.total) returning * into pay; end if;
    update payments set status = 'aprobado', method = coalesce(p_method, method), verified_amount = p_amount, bank_reference = v_ref, reason = null, reviewed_by = auth.uid(), reviewed_at = now() where id = pay.id;
    if p_method is not null then update bookings set payment_method = p_method where id = b.id; end if;
    perform confirm_booking_internal(b.id);
  elsif p_action = 'rechazar' then
    if length(coalesce(trim(p_reason), '')) < 5 then perform fail('Indica el motivo del rechazo.'); end if;
    update payments set status = 'rechazado', reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now() where id = pay.id;
    update bookings set status = 'rechazada', status_reason = p_reason, expires_at = null where id = b.id;
    perform release_booking(b.id);
    perform notify(b.contact_email, 'pago_rechazado', booking_payload(b.id));
  elsif p_action = 'solicitar' then
    if pay.id is null or pay.method = 'planilla' then perform fail('No hay un comprobante que reemplazar.'); end if;
    if length(coalesce(trim(p_reason), '')) < 5 then perform fail('Explica al cliente qué debe corregir.'); end if;
    update payments set status = 'comprobante_solicitado', reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now() where id = pay.id;
    update bookings set status = 'comprobante_solicitado', status_reason = p_reason where id = b.id; -- el cupo sigue retenido
    perform notify(b.contact_email, 'comprobante_solicitado', booking_payload(b.id));
  else perform fail('Acción no válida.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── Cancelar / reagendar ─────────────
create function public.policy_allows(p_booking uuid, p_key text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare h int := setting_int(p_key); v_first timestamptz;
begin
  if h is null then return false; end if;
  select min(s.starts_at) into v_first from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = p_booking;
  return v_first > now() + make_interval(hours => h);
end $$;

create function public.cancel_booking(p_token uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings; v_staff boolean := has_perm('reservas.gestionar');
begin
  select * into b from bookings where public_token = p_token for update;
  if not found then perform fail('La reserva no existe.'); end if;
  if b.status in ('cancelada','expirada','rechazada') then perform fail('La reserva ya no está activa.'); end if;
  if not v_staff and b.status <> 'pendiente_pago' and not policy_allows(b.id, 'cancel_hours_before') then
    perform fail('Esta reserva no se puede cancelar en línea. Escríbenos por WhatsApp y te ayudamos.');
  end if;
  if exists (select 1 from attendance a join tickets t on t.id = a.ticket_id where t.booking_id = b.id) and not v_staff then perform fail('La reserva ya registra ingresos.'); end if;
  update bookings set status = 'cancelada', status_reason = left(p_reason, 300), expires_at = null where id = b.id;
  delete from memberships where booking_id = b.id;
  perform release_booking(b.id);
  perform notify(b.contact_email, 'cancelacion', booking_payload(b.id));
  return jsonb_build_object('ok', true);
end $$;

create function public.reschedule_booking(p_token uuid, p_date date, p_time time) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings; pl plans; v_new uuid[]; v_all uuid[]; v_id uuid; v_staff boolean := has_perm('reservas.gestionar'); v_problem text;
begin
  select * into b from bookings where public_token = p_token for update;
  if not found or b.status <> 'confirmada' then perform fail('Solo se pueden reagendar reservas confirmadas.'); end if;
  select * into pl from plans where id = b.plan_id;
  if pl.kind is distinct from 'pase' then perform fail('Los planes con horario fijo se reagendan directamente con el equipo del centro.'); end if;
  if not v_staff and not policy_allows(b.id, 'reschedule_hours_before') then perform fail('Esta reserva no se puede reagendar en línea. Escríbenos por WhatsApp y te ayudamos.'); end if;
  if exists (select 1 from attendance a join tickets t on t.id = a.ticket_id where t.booking_id = b.id) then perform fail('La reserva ya registra ingresos.'); end if;
  if not v_staff and p_date > today_cl() + coalesce(setting_int('booking_horizon_days'), 30) then perform fail('Todavía no se puede reservar con tanta anticipación.'); end if;
  select array_agg(x.session_id order by x.session_id) filter (where x.session_id is not null), max(x.problem) into v_new, v_problem
    from resolve_sessions(pl, null, p_date, p_time, null, b.participant_age) x;
  if v_problem is not null or v_new is null then perform fail(coalesce(v_problem, 'Ese horario no existe') || '.'); end if;
  select array_agg(distinct x order by x) into v_all from (select unnest(v_new) x union select session_id from booking_sessions where booking_id = b.id) q;
  perform 1 from sessions where id = any(v_all) order by id for update;
  perform touch_sessions_of(b.id);
  delete from booking_sessions where booking_id = b.id;
  foreach v_id in array v_new loop perform allocate(b.id, v_id, b.people); end loop;
  update bookings set period_start = p_date, period_end = p_date, start_time = p_time where id = b.id;
  perform touch_sessions_of(b.id);
  perform notify(b.contact_email, 'reagendada', booking_payload(b.id));
  return jsonb_build_object('ok', true);
end $$;

-- Vista de una reserva para quien posee el enlace secreto (token).
create function public.get_booking(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b bookings; v_status text;
begin
  select * into b from bookings where public_token = p_token;
  if not found then return null; end if;
  v_status := case when b.status = 'pendiente_pago' and b.expires_at <= now() then 'expirada' else b.status::text end;
  return jsonb_build_object('id', b.id, 'code', b.code, 'token', b.public_token, 'status', v_status, 'status_reason', b.status_reason,
    'contact_name', b.contact_name, 'participant_name', b.participant_name, 'people', b.people, 'subtotal', b.subtotal, 'discount', b.discount,
    'gift_applied', b.gift_applied, 'total', b.total, 'expires_at', b.expires_at, 'payment_method', b.payment_method, 'server_now', now(),
    'activity', (select name from activities where id = b.activity_id), 'plan', coalesce((select name from courses where id = b.course_id), (select name from plans where id = b.plan_id), 'Arriendo de carriles'),
    'kind', (select kind from plans where id = b.plan_id), 'period_start', b.period_start, 'period_end', b.period_end,
    'can_cancel', v_status = 'pendiente_pago' or (v_status in ('confirmada','pendiente_validacion') and policy_allows(b.id, 'cancel_hours_before')),
    'can_reschedule', v_status = 'confirmada' and policy_allows(b.id, 'reschedule_hours_before') and (select kind = 'pase' from plans where id = b.plan_id),
    'activity_id', b.activity_id,
    'discounts', (select coalesce(jsonb_agg(jsonb_build_object('description', description, 'amount', amount)), '[]') from booking_discounts where booking_id = b.id),
    'sessions', (select coalesce(jsonb_agg(x order by x.date, x.start), '[]') from (select distinct s.date, to_char(s.start_time, 'HH24:MI') start, to_char(s.end_time, 'HH24:MI') as "end"
        from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id) x),
    'bank', case when v_status in ('pendiente_pago','comprobante_solicitado') and b.payment_method = 'transferencia' then setting('bank') end,
    'tickets', case when v_status = 'confirmada' then (select jsonb_agg(jsonb_build_object('n', person_no, 'token', token) order by person_no) from tickets where booking_id = b.id) end);
end $$;

-- ───────────── Control de acceso QR ─────────────
create function public.check_in(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare t tickets; b bookings; v_before int := setting_int('checkin_minutes_before'); s record; v_any boolean := false; v_ids uuid[]; v_info jsonb; pl plans;
begin
  perform require_perm('asistencia.registrar');
  select * into t from tickets where token = trim(p_token) for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'Código QR no válido'); end if;
  select * into b from bookings where id = t.booking_id;
  select * into pl from plans where id = b.plan_id;
  v_info := jsonb_build_object('name', b.participant_name, 'person_no', t.person_no, 'people', b.people, 'code', b.code,
    'activity', (select name from activities where id = b.activity_id), 'plan', pl.name);
  if b.status <> 'confirmada' then return v_info || jsonb_build_object('ok', false, 'reason', 'La reserva no está confirmada (' || replace(b.status::text, '_', ' ') || ')'); end if;
  for s in select distinct x.* from booking_sessions bs join sessions x on x.id = bs.session_id where bs.booking_id = b.id and x.date = today_cl() order by x.starts_at loop
    v_any := true;
    if s.status = 'programada' and now() <= s.ends_at and (v_before is null or now() >= s.starts_at - make_interval(mins => v_before)) then
      if exists (select 1 from attendance where ticket_id = t.id and session_id = s.id) then
        return v_info || jsonb_build_object('ok', false, 'reason', 'Este ingreso ya fue utilizado', 'start', to_char(s.start_time, 'HH24:MI'));
      end if;
      -- En modalidades de 2 bloques continuos, un solo ingreso cubre ambos.
      select array_agg(distinct x.id) into v_ids from booking_sessions bs join sessions x on x.id = bs.session_id
        where bs.booking_id = b.id and x.date = s.date and (x.id = s.id or (coalesce(pl.blocks_per_day, 1) = 2 and x.starts_at > s.starts_at));
      insert into attendance (ticket_id, session_id, method, checked_by) select t.id, unnest(v_ids), 'qr', auth.uid() on conflict do nothing;
      return v_info || jsonb_build_object('ok', true, 'start', to_char(s.start_time, 'HH24:MI'), 'end', to_char(s.end_time, 'HH24:MI'),
        'lanes', (select jsonb_agg(distinct lane_id) from booking_sessions where booking_id = b.id and session_id = s.id));
    end if;
  end loop;
  if v_any then return v_info || jsonb_build_object('ok', false, 'reason', 'Fuera del horario reservado'); end if;
  return v_info || jsonb_build_object('ok', false, 'reason', 'No tiene una sesión reservada para hoy');
end $$;

create function public.mark_attendance(p_ticket uuid, p_session uuid, p_present boolean) returns void
language plpgsql security definer set search_path = public as $$
declare b bookings;
begin
  perform require_perm('asistencia.registrar');
  select x.* into b from tickets t join bookings x on x.id = t.booking_id where t.id = p_ticket;
  if not found or b.status <> 'confirmada' or not exists (select 1 from booking_sessions where booking_id = b.id and session_id = p_session) then
    perform fail('La persona no tiene una reserva confirmada en esta sesión.'); end if;
  if my_role() = 'profesor' and not teaches_booking(b.id) then perform fail('Solo puedes registrar asistencia de tus clases.'); end if;
  if (select date from sessions where id = p_session) > today_cl() then perform fail('No se puede registrar asistencia en una fecha futura.'); end if;
  if p_present then insert into attendance (ticket_id, session_id, method, checked_by) values (p_ticket, p_session, 'manual', auth.uid()) on conflict do nothing;
  else delete from attendance where ticket_id = p_ticket and session_id = p_session; end if;
end $$;

-- ───────────── Solicitudes públicas ─────────────
create function public.join_waitlist(p_session uuid, p_name text, p_email text, p_phone text, p_people int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(trim(p_name)) not between 3 and 120 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or p_people not between 1 and 10 then perform fail('Revisa los datos ingresados.'); end if;
  if not exists (select 1 from sessions where id = p_session and starts_at > now() and status = 'programada') then perform fail('La sesión ya no está disponible.'); end if;
  if session_remaining(p_session) >= p_people then perform fail('Todavía hay cupos: puedes reservar directamente.'); end if;
  insert into waitlist (session_id, name, email, phone, people) values (p_session, trim(p_name), lower(trim(p_email)), left(p_phone, 30), p_people)
  on conflict (session_id, lower(email)) do update set people = excluded.people, status = 'esperando', name = excluded.name;
end $$;

create function public.submit_rental(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_email text := lower(trim(p->>'email')); v_days int[];
begin
  select array_agg(distinct x::int order by x::int) into v_days from jsonb_array_elements_text(p->'weekdays') x;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(trim(p->>'name')) < 3 or length(trim(p->>'organization')) < 2 then perform fail('Revisa los datos ingresados.'); end if;
  if v_days is null or not v_days <@ '{1,2,3,4,5,6,7}' then perform fail('Selecciona al menos un día.'); end if;
  if (p->>'start_date')::date < today_cl() then perform fail('La fecha de inicio ya pasó.'); end if;
  if (p->>'people')::int > (p->>'lanes')::int * coalesce(setting_int('rental_max_per_lane'), 8) then
    perform fail('Máximo ' || coalesce(setting_int('rental_max_per_lane'), 8) || ' personas por carril: aumenta la cantidad de carriles.'); end if;
  if (select count(*) from rental_requests where lower(contact_email) = v_email and status = 'pendiente') >= 3 then perform fail('Ya tienes solicitudes pendientes de respuesta.'); end if;
  insert into rental_requests (user_id, contact_name, contact_email, contact_phone, organization_name, group_type, lanes_count, people, weekly_frequency, weekdays, start_time, start_date, message)
  values (auth.uid(), left(trim(p->>'name'), 120), v_email, left(p->>'phone', 30), left(trim(p->>'organization'), 160), left(p->>'group_type', 60),
    (p->>'lanes')::int, (p->>'people')::int, cardinality(v_days), v_days, (p->>'time')::time, (p->>'start_date')::date, left(p->>'message', 1000)) returning id into v_id;
  return v_id;
end $$;

create function public.submit_contact(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p->>'email', '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(trim(p->>'message')) not between 5 and 2000 or length(trim(p->>'name')) < 3 then perform fail('Revisa los datos ingresados.'); end if;
  if (select count(*) from contact_messages where email = lower(p->>'email') and created_at > now() - interval '1 hour') >= 3 then perform fail('Ya recibimos tus mensajes. Te responderemos pronto.'); end if;
  insert into contact_messages (name, email, phone, subject, message) values (left(p->>'name', 120), lower(p->>'email'), left(p->>'phone', 30), left(coalesce(p->>'subject', 'Consulta'), 120), p->>'message');
end $$;

create function public.request_evaluation(p_student uuid, p_date date, p_message text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from students where id = p_student and guardian_id = auth.uid()) then perform fail('Selecciona un alumno de tu cuenta.'); end if;
  if exists (select 1 from evaluations where student_id = p_student and status in ('solicitada','agendada')) then perform fail('Este alumno ya tiene una evaluación en curso.'); end if;
  insert into evaluations (student_id, preferred_date, message) values (p_student, p_date, left(p_message, 500));
end $$;

create function public.request_org_membership(p_code text, p_rut text) returns text language plpgsql security definer set search_path = public as $$
declare o organizations; pr profiles;
begin
  select * into pr from profiles where id = auth.uid();
  if not found then perform fail('Inicia sesión para continuar.'); end if;
  select * into o from organizations where upper(join_code) = upper(trim(p_code)) and active and (ends_on is null or ends_on >= today_cl());
  if not found then perform fail('El código de convenio no es válido o no está vigente.'); end if;
  if exists (select 1 from org_members where organization_id = o.id and (user_id = pr.id or lower(email) = lower(pr.email))) then perform fail('Ya existe una solicitud asociada a tu cuenta.'); end if;
  insert into org_members (organization_id, user_id, full_name, email, rut) values (o.id, pr.id, pr.full_name, pr.email, left(p_rut, 15));
  return o.name;
end $$;

create function public.set_member_status(p_member uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare m org_members;
begin
  select * into m from org_members where id = p_member;
  if not found then perform fail('El trabajador no existe.'); end if;
  if not manages_org(m.organization_id) then perform require_perm('convenios.gestionar'); end if;
  if p_status not in ('pendiente','validado','rechazado') then perform fail('Estado no válido.'); end if;
  if m.user_id = auth.uid() and not has_perm('convenios.gestionar') then perform fail('No puedes modificar tu propia validación.'); end if;
  update org_members set status = p_status, validated_by = auth.uid(), validated_at = now() where id = p_member;
end $$;

-- ───────────── Administración ─────────────
create function public.approve_rental(p_request uuid, p_lanes int[], p_until date, p_total int, p_notes text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q rental_requests; a activities; v_sid uuid; d date; l int; v_bid uuid; n int := 0; v_cap int := coalesce(setting_int('rental_max_per_lane'), 8); c record; v_first date; v_last date;
begin
  perform require_perm('reservas.gestionar');
  select * into q from rental_requests where id = p_request for update;
  if not found or q.status <> 'pendiente' then perform fail('La solicitud ya fue procesada.'); end if;
  if coalesce(cardinality(p_lanes), 0) <> q.lanes_count then perform fail('Selecciona ' || q.lanes_count || ' carril(es).'); end if;
  if p_total is null or p_total < 0 then perform fail('Indica el total a cobrar.'); end if;
  if p_until < q.start_date or p_until - q.start_date > 370 then perform fail('Revisa la fecha de término.'); end if;
  select * into a from activities where slug = 'arriendo-de-carriles';
  insert into bookings (code, user_id, activity_id, contact_name, contact_email, contact_phone, participant_name, people, subtotal, total, period_start, period_end, start_time, source, notes, created_by)
  values (new_booking_code(), q.user_id, a.id, q.contact_name, q.contact_email, q.contact_phone, q.organization_name, q.people, p_total, p_total, q.start_date, p_until, q.start_time, 'arriendo', p_notes, auth.uid()) returning id into v_bid;
  d := greatest(q.start_date, today_cl());
  while d <= p_until loop
    if extract(isodow from d)::int = any(q.weekdays) and not closure_covers(d, q.start_time, q.start_time + interval '1 hour') then
      insert into sessions (activity_id, rental_id, date, start_time, end_time, starts_at, ends_at, is_manual)
        values (a.id, q.id, d, q.start_time, q.start_time + interval '1 hour', now(), now(), true) returning id into v_sid;
      foreach l in array p_lanes loop
        begin
          insert into session_lanes (session_id, lane_id, capacity, period) values (v_sid, l, v_cap, 'empty');
        exception when exclusion_violation then
          select ac.name, s.start_time into c from session_lanes sl join sessions s on s.id = sl.session_id join activities ac on ac.id = s.activity_id
            where sl.lane_id = l and sl.active and s.id <> v_sid and sl.period && tstzrange((d + q.start_time) at time zone 'America/Santiago', (d + q.start_time + interval '1 hour') at time zone 'America/Santiago') limit 1;
          perform fail('El carril ' || l || ' está asignado a ' || c.name || ' el ' || to_char(d, 'DD-MM-YYYY') || ' a las ' || to_char(c.start_time, 'HH24:MI') || '. Libéralo o elige otro.');
        end;
        insert into booking_sessions values (v_bid, v_sid, l, v_cap); -- carril exclusivo: ocupa toda su capacidad
      end loop;
      n := n + 1; v_first := coalesce(v_first, d); v_last := d;
    end if;
    d := d + 1;
  end loop;
  if n = 0 then perform fail('No hay fechas válidas en ese rango.'); end if;
  update bookings set period_start = v_first, period_end = v_last where id = v_bid;
  update rental_requests set status = 'aprobada', booking_id = v_bid, admin_notes = p_notes where id = p_request;
  perform notify(q.contact_email, 'arriendo_aprobado', booking_payload(v_bid));
  return jsonb_build_object('sessions', n, 'booking_id', v_bid);
end $$;

create function public.reject_rental(p_request uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare q rental_requests;
begin
  perform require_perm('reservas.gestionar');
  update rental_requests set status = 'rechazada', admin_notes = p_reason where id = p_request and status = 'pendiente' returning * into q;
  if not found then perform fail('La solicitud ya fue procesada.'); end if;
  perform notify(q.contact_email, 'arriendo_rechazado', jsonb_build_object('name', q.contact_name, 'reason', p_reason));
end $$;

-- Crea o actualiza un curso y sus sesiones.
create function public.publish_course(p_course uuid, p_lanes jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare c courses; v_sched uuid; x jsonb; res jsonb;
begin
  perform require_perm('catalogo.gestionar');
  select * into c from courses where id = p_course;
  if not found then perform fail('El curso no existe.'); end if;
  if exists (select 1 from sessions s join booking_sessions b on b.session_id = s.id where s.course_id = c.id) then perform fail('El curso ya tiene inscritos: ajusta sus sesiones desde Control de carriles.'); end if;
  delete from sessions where course_id = c.id; delete from schedules where course_id = c.id;
  insert into schedules (activity_id, course_id, label, weekdays, start_time, end_time, min_age, max_age, instructor_id, valid_from, valid_until)
    values (c.activity_id, c.id, c.name, c.weekdays, c.start_time, c.end_time, c.min_age, c.max_age, c.instructor_id, c.start_date, c.end_date) returning id into v_sched;
  for x in select * from jsonb_array_elements(p_lanes) loop
    insert into schedule_lanes values (v_sched, (x->>'lane')::int, (x->>'capacity')::int, c.instructor_id);
  end loop;
  res := generate_sessions_internal(greatest(c.start_date, today_cl()), c.end_date, v_sched);
  if jsonb_array_length(res->'conflicts') > 0 then
    perform fail('Hay cruces de carril: ' || (select string_agg('carril ' || (y->>'lane') || ' el ' || (y->>'date'), ', ') from (select y from jsonb_array_elements(res->'conflicts') y limit 3) q) || '. Libera el carril o cambia el horario.');
  end if;
  return res;
end $$;

-- Bloquea sesiones por cierre temporal e informa a los afectados.
create function public.add_special_date(p_date date, p_kind text, p_start time, p_end time, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_n int := 0; v_b int := 0; r record;
begin
  perform require_perm('catalogo.gestionar');
  insert into special_dates (date, kind, start_time, end_time, reason) values (p_date, p_kind, p_start, p_end, p_reason);
  if p_kind = 'cierre' then
    update sessions set status = 'bloqueada' where date = p_date and status = 'programada' and starts_at > now()
      and (p_start is null or (start_time < coalesce(p_end, '23:59') and end_time > p_start));
    get diagnostics v_n = row_count;
  else
    -- Feriado: retira las sesiones normales sin reservas y genera las del horario de feriado.
    delete from sessions s where s.date = p_date and s.starts_at > now() and not s.is_manual and s.course_id is null
      and not exists (select 1 from booking_sessions b where b.session_id = s.id) and not exists (select 1 from schedules k where k.id = s.schedule_id and k.on_holidays);
    perform generate_sessions_internal(p_date, p_date);
  end if;
  for r in select distinct b.id, b.contact_email from booking_sessions bs join bookings b on b.id = bs.booking_id join sessions s on s.id = bs.session_id
           where s.date = p_date and s.status = 'bloqueada' and is_occupying(b.status, b.expires_at) loop
    v_b := v_b + 1;
    perform notify(r.contact_email, 'sesion_suspendida', booking_payload(r.id) || jsonb_build_object('reason', p_reason, 'day', p_date), 'suspendida:' || r.id || ':' || p_date);
  end loop;
  return jsonb_build_object('blocked', v_n, 'affected', v_b);
end $$;

create function public.remove_special_date(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare sd special_dates;
begin
  perform require_perm('catalogo.gestionar');
  delete from special_dates where id = p_id returning * into sd;
  update sessions set status = 'programada' where date = sd.date and status = 'bloqueada' and not closure_covers(date, start_time, end_time);
end $$;

create function public.set_user_role(p_user uuid, p_role public.app_role) returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_perm('usuarios.roles');
  if p_user = auth.uid() then perform fail('No puedes cambiar tu propio rol.'); end if;
  if (p_role = 'superadmin' or (select role from profiles where id = p_user) = 'superadmin') and my_role() <> 'superadmin' then perform fail('Solo un superadministrador puede hacerlo.'); end if;
  update profiles set role = p_role where id = p_user;
end $$;

create function public.lane_board(p_date date) returns table (session_id uuid, lane_id int, activity_id uuid, activity text, color text, start_time time, end_time time,
  capacity int, taken int, instructor text, instructor_id uuid, status text, label text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (has_perm('carriles.gestionar') or has_perm('reservas.ver') or has_perm('asistencia.registrar')) then perform require_perm('carriles.gestionar'); end if;
  return query select s.id, sl.lane_id, a.id, a.name, a.color, s.start_time, s.end_time, sl.capacity, lane_taken(s.id, sl.lane_id),
      coalesce(i1.full_name, i2.full_name), coalesce(sl.instructor_id, s.instructor_id), s.status::text, coalesce(c.name, rr.organization_name, sc.label)
    from sessions s join activities a on a.id = s.activity_id left join session_lanes sl on sl.session_id = s.id
      left join instructors i1 on i1.id = sl.instructor_id left join instructors i2 on i2.id = s.instructor_id
      left join courses c on c.id = s.course_id left join rental_requests rr on rr.id = s.rental_id left join schedules sc on sc.id = s.schedule_id
    where s.date = p_date and s.status <> 'cancelada' order by s.start_time, sl.lane_id;
end $$;

create function public.dashboard(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t date := today_cl(); z text := 'America/Santiago';
begin
  perform require_perm('dashboard.ver');
  return jsonb_build_object(
    'income_today', (select coalesce(sum(b.total), 0) from payments p join bookings b on b.id = p.booking_id where p.status = 'aprobado' and p.method <> 'planilla' and (p.reviewed_at at time zone z)::date = t and b.status = 'confirmada'),
    'income_month', (select coalesce(sum(b.total), 0) from payments p join bookings b on b.id = p.booking_id where p.status = 'aprobado' and p.method <> 'planilla' and date_trunc('month', p.reviewed_at at time zone z) = date_trunc('month', t::timestamp) and b.status = 'confirmada'),
    'payroll_month', (select coalesce(sum(total), 0) from bookings where payment_method = 'planilla' and status = 'confirmada' and date_trunc('month', confirmed_at at time zone z) = date_trunc('month', t::timestamp)),
    'bookings_today', (select count(distinct b.id) from booking_sessions bs join bookings b on b.id = bs.booking_id join sessions s on s.id = bs.session_id where s.date = t and is_occupying(b.status, b.expires_at)),
    'pending_payments', (select count(*) from bookings where status = 'pendiente_validacion'),
    'spots_today', (select coalesce(sum(session_remaining(id)), 0) from sessions where date = t and status = 'programada' and starts_at > now() and rental_id is null),
    'active_clients', (select count(distinct lower(contact_email)) from bookings where status = 'confirmada' and period_end >= t),
    'expiring', (select count(*) from memberships m join plans p on p.id = m.plan_id where p.kind = 'mensual' and m.ends_on between t and t + 7),
    'pending_rentals', (select count(*) from rental_requests where status = 'pendiente'),
    'pending_evaluations', (select count(*) from evaluations where status = 'solicitada'),
    'occupancy', (select case when sum(sl.capacity) > 0 then round(100.0 * sum(lane_taken(sl.session_id, sl.lane_id)) / sum(sl.capacity), 1) end
        from session_lanes sl join sessions s on s.id = sl.session_id where s.date between p_from and p_to and sl.active and s.status = 'programada'),
    'income_series', (select coalesce(jsonb_agg(jsonb_build_object('date', d::date, 'total', (select coalesce(sum(b.total), 0) from payments p join bookings b on b.id = p.booking_id
        where p.status = 'aprobado' and p.method <> 'planilla' and b.status = 'confirmada' and (p.reviewed_at at time zone z)::date = d::date)) order by d), '[]') from generate_series(p_from::timestamp, p_to::timestamp, '1 day') d),
    'by_activity', (select coalesce(jsonb_agg(x order by x.bookings desc), '[]') from (select a.name, count(*)::int bookings, sum(b.total)::int income from bookings b join activities a on a.id = b.activity_id
        where b.status = 'confirmada' and (b.created_at at time zone z)::date between p_from and p_to group by a.name) x),
    'by_hour', (select coalesce(jsonb_agg(x order by x.hour), '[]') from (select to_char(s.start_time, 'HH24:MI') as hour, sum(bs.people)::int people from booking_sessions bs join bookings b on b.id = bs.booking_id
        join sessions s on s.id = bs.session_id where s.date between p_from and p_to and s.rental_id is null and is_occupying(b.status, b.expires_at) group by 1) x));
end $$;

create function public.org_report(p_org uuid, p_month date) returns table (code text, worker text, email text, rut text, plan text, period_start date, period_end date, method text, status text, total int, classes_used int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not manages_org(p_org) then perform require_perm('convenios.gestionar'); end if;
  return query select b.code, b.contact_name, b.contact_email, m.rut, pl.name, b.period_start, b.period_end, b.payment_method, b.status::text, b.total,
      (select count(*)::int from attendance a join tickets t on t.id = a.ticket_id where t.booking_id = b.id)
    from bookings b left join plans pl on pl.id = b.plan_id left join org_members m on m.organization_id = b.organization_id and lower(m.email) = lower(b.contact_email)
    where b.organization_id = p_org and b.status in ('confirmada','pendiente_validacion') and date_trunc('month', b.period_start::timestamp) = date_trunc('month', p_month::timestamp)
    order by b.contact_name;
end $$;

-- ───────────── Procesos programados ─────────────
create function public.enqueue_reminders() returns void language plpgsql security definer set search_path = public as $$
begin
  perform notify(b.contact_email, 'recordatorio', booking_payload(b.id) || jsonb_build_object('date', x.at), 'recordatorio:' || b.id || ':' || x.d)
    from bookings b join lateral (select min(s.starts_at) at, s.date d from booking_sessions bs join sessions s on s.id = bs.session_id
      where bs.booking_id = b.id and s.status = 'programada' and s.starts_at between now() and now() + make_interval(hours => coalesce(setting_int('reminder_hours_before'), 24)) group by s.date) x on true
    where b.status = 'confirmada' and b.source <> 'arriendo';
  perform notify(b.contact_email, 'mensualidad_por_vencer', booking_payload(b.id) || jsonb_build_object('ends_on', m.ends_on), 'vence:' || m.id)
    from memberships m join bookings b on b.id = m.booking_id join plans p on p.id = m.plan_id
    where p.kind = 'mensual' and b.status = 'confirmada' and m.ends_on between today_cl() and today_cl() + coalesce(setting_int('renewal_notice_days'), 5);
end $$;

create function public.nightly() returns void language plpgsql security definer set search_path = public as $$
begin perform generate_sessions_internal(today_cl(), today_cl() + 120); end $$;

create function public.claim_notifications(p_limit int default 20) returns setof public.notifications language sql security definer set search_path = public as $$
  update notifications set status = 'enviando', attempts = attempts + 1 where id in (
    select id from notifications where (status = 'pendiente' or (status = 'fallida' and attempts < 4)) order by created_at limit p_limit for update skip locked) returning * $$;

-- ───────────── Auditoría ─────────────
create function public.audit() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb;
begin
  if auth.uid() is null or current_setting('app.skip_audit', true) = '1' then return null; end if;
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    if tg_table_name = 'bookings' and (o->>'status') = (n->>'status') and (o->>'period_start') = (n->>'period_start') then return null; end if;
    if tg_table_name = 'profiles' and (o->>'role') = (n->>'role') and (o->>'active') = (n->>'active') then return null; end if;
    if o = n then return null; end if;
  end if;
  insert into audit_log (actor_id, actor_email, table_name, record_id, action, old_data, new_data)
  values (auth.uid(), (select email from profiles where id = auth.uid()), tg_table_name, coalesce(n->>'id', o->>'id', n->>'key', o->>'key', n->>'session_id', o->>'session_id'), tg_op, o - 'public_token', n - 'public_token');
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['profiles','role_permissions','instructors','activities','plans','rental_rates','lanes','courses','schedules','schedule_lanes','special_dates','session_lanes','organizations','org_members','org_payments','promotions','gift_cards','payments','settings','evaluations','rental_requests','bookings'] loop
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.audit()', t);
  end loop;
end $$;

-- ═════════ 20270101000003_seguridad.sql ═════════
-- ───────────── Matriz de permisos ─────────────
insert into public.role_permissions (role, permission)
select 'admin'::public.app_role, p from unnest(array['dashboard.ver','reservas.ver','reservas.gestionar','pagos.ver','pagos.aprobar','carriles.gestionar','catalogo.gestionar',
  'clientes.ver','clientes.gestionar','profesores.gestionar','convenios.gestionar','asistencia.registrar','promociones.gestionar','reportes.ver',
  'configuracion.gestionar','auditoria.ver']) p
union all select 'recepcion', p from unnest(array['reservas.ver','reservas.gestionar','pagos.ver','clientes.ver','asistencia.registrar']) p
union all select 'profesor', 'asistencia.registrar';

-- ───────────── Vistas (respetan RLS del usuario que consulta) ─────────────
create view public.v_bookings with (security_invoker = true) as
  select b.id, b.code, b.public_token, b.user_id, b.student_id, b.organization_id, b.activity_id, b.plan_id, b.contact_name, b.contact_email, b.contact_phone,
    b.participant_name, b.participant_age, b.people,
    case when b.status = 'pendiente_pago' and b.expires_at <= now() then 'expirada' else b.status::text end as status,
    b.payment_method, b.subtotal, b.discount, b.gift_applied, b.total, b.expires_at, b.period_start, b.period_end,
    to_char(b.start_time, 'HH24:MI') as start_time, to_char(b.start_time_weekend, 'HH24:MI') as start_time_weekend,
    b.source, b.notes, b.status_reason, b.created_at, (b.created_at at time zone 'America/Santiago')::date as created_on, b.confirmed_at,
    a.name as activity, a.slug as activity_slug, coalesce(c.name, p.name, 'Arriendo de carriles') as plan, p.kind::text as plan_kind, o.name as organization
  from public.bookings b join public.activities a on a.id = b.activity_id left join public.plans p on p.id = b.plan_id
  left join public.courses c on c.id = b.course_id left join public.organizations o on o.id = b.organization_id;

create view public.v_payments with (security_invoker = true) as
  select y.id, y.booking_id, y.method, y.amount, y.verified_amount, y.status, y.bank_reference, y.reason, y.reviewed_at, y.created_at,
    (y.created_at at time zone 'America/Santiago')::date as created_on, b.code, b.contact_name, b.contact_email, b.contact_phone, b.total, b.user_id, b.status::text as booking_status, a.name as activity,
    pr.id as proof_id, pr.path as proof_path, pr.mime as proof_mime, pr.created_at as proof_at, pr.duplicate_of,
    (select b2.code from public.payment_proofs d join public.bookings b2 on b2.id = d.booking_id where d.id = pr.duplicate_of) as duplicate_code, rv.full_name as reviewer
  from public.payments y join public.bookings b on b.id = y.booking_id join public.activities a on a.id = b.activity_id
  left join lateral (select * from public.payment_proofs x where x.payment_id = y.id order by x.created_at desc limit 1) pr on true
  left join public.profiles rv on rv.id = y.reviewed_by;

create view public.v_memberships with (security_invoker = true) as
  select m.id, m.booking_id, m.user_id, m.student_id, m.plan_id, m.starts_on, m.ends_on, m.classes_total, b.code, b.public_token, b.contact_name, b.contact_email, b.contact_phone,
    b.participant_name, b.total, b.activity_id, to_char(b.start_time, 'HH24:MI') as start_time, to_char(b.start_time_weekend, 'HH24:MI') as start_time_weekend,
    p.name as plan, p.kind::text as plan_kind, a.name as activity, a.slug as activity_slug,
    (select count(distinct x.session_id) from public.attendance x join public.tickets t on t.id = x.ticket_id where t.booking_id = m.booking_id)::int as classes_used,
    case when m.starts_on > public.today_cl() then 'por_iniciar' when m.ends_on < public.today_cl() then 'vencida' when m.ends_on <= public.today_cl() + 7 then 'por_vencer' else 'activa' end as state
  from public.memberships m join public.bookings b on b.id = m.booking_id join public.plans p on p.id = m.plan_id join public.activities a on a.id = b.activity_id
  where b.status = 'confirmada';

create view public.v_roster with (security_invoker = true) as
  select distinct bs.session_id, s.date, to_char(s.start_time, 'HH24:MI') as start_time, to_char(s.end_time, 'HH24:MI') as end_time, s.activity_id, ac.name as activity,
    b.id as booking_id, b.code, b.participant_name, b.contact_name, b.contact_phone, b.people, t.id as ticket_id, t.person_no, at.checked_at, at.method
  from public.booking_sessions bs join public.sessions s on s.id = bs.session_id join public.activities ac on ac.id = s.activity_id
  join public.bookings b on b.id = bs.booking_id join public.tickets t on t.booking_id = b.id
  left join public.attendance at on at.ticket_id = t.id and at.session_id = bs.session_id
  where b.status = 'confirmada';

create view public.v_booking_sessions with (security_invoker = true) as
  select distinct bs.booking_id, s.id as session_id, s.date, to_char(s.start_time, 'HH24:MI') as start_time, to_char(s.end_time, 'HH24:MI') as end_time, s.starts_at, s.status::text as session_status
  from public.booking_sessions bs join public.sessions s on s.id = bs.session_id;

create view public.v_students with (security_invoker = true) as
  select st.id, st.full_name, st.birthdate, st.relationship, st.notes, st.active, st.created_at, st.guardian_id, extract(year from age(public.today_cl(), st.birthdate))::int as age,
    p.full_name as guardian, p.email as guardian_email, p.phone as guardian_phone,
    (select e.status from public.evaluations e where e.student_id = st.id order by e.created_at desc limit 1) as evaluation
  from public.students st join public.profiles p on p.id = st.guardian_id;

create view public.v_evaluations with (security_invoker = true) as
  select e.*, st.full_name as student, extract(year from age(public.today_cl(), st.birthdate))::int as age, st.guardian_id, p.full_name as guardian, p.phone as guardian_phone, p.email as guardian_email
  from public.evaluations e join public.students st on st.id = e.student_id join public.profiles p on p.id = st.guardian_id;

create view public.v_org_members with (security_invoker = true) as
  select m.id, m.organization_id, m.user_id, m.full_name, m.email, m.rut, m.is_manager, m.status, m.created_at, m.validated_at, o.name as organization,
    o.payroll_deduction, o.starts_on, o.ends_on, o.active as org_active
  from public.org_members m join public.organizations o on o.id = m.organization_id;

-- ───────────── Row Level Security ─────────────
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Se parte de cero: nada es accesible salvo lo que se concede explícitamente.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Lectura del catálogo (pública, con convenio oculto)
grant select on public.activities, public.plans, public.rental_rates, public.lanes, public.courses, public.schedules, public.special_dates, public.sessions to anon, authenticated;
grant select on public.settings, public.instructors to anon, authenticated;
create policy lee on public.activities for select using ((is_public and (not convenio_only or public.my_active_org() is not null)) or public.has_perm('reservas.ver') or public.has_perm('catalogo.gestionar'));
create policy lee on public.plans for select using ((active and (not convenio_only or public.my_active_org() is not null)) or public.has_perm('reservas.ver') or public.has_perm('catalogo.gestionar'));
create policy lee on public.rental_rates for select using (true);
create policy lee on public.lanes for select using (true);
create policy lee on public.courses for select using (true);
create policy lee on public.schedules for select using (true);
create policy lee on public.special_dates for select using (true);
create policy lee on public.sessions for select using (rental_id is null or public.has_perm('reservas.ver') or public.has_perm('carriles.gestionar') or public.has_perm('asistencia.registrar'));
create policy lee_propias on public.sessions for select to authenticated using (exists (select 1 from public.booking_sessions bs where bs.session_id = sessions.id));
create policy lee on public.settings for select using (is_public or public.has_perm('configuracion.gestionar'));
create policy lee on public.instructors for select using (public.has_perm('reservas.ver') or public.has_perm('profesores.gestionar') or profile_id = auth.uid());

-- Escritura administrativa por permiso
do $$ declare r record; begin
  for r in select * from (values
    ('activities','catalogo.gestionar'),('plans','catalogo.gestionar'),('rental_rates','catalogo.gestionar'),('courses','catalogo.gestionar'),
    ('schedules','catalogo.gestionar'),('schedule_lanes','catalogo.gestionar'),('lanes','carriles.gestionar'),('sessions','carriles.gestionar'),
    ('session_lanes','carriles.gestionar'),('instructors','profesores.gestionar'),('organizations','convenios.gestionar'),('org_payments','convenios.gestionar'),
    ('promotions','promociones.gestionar'),('gift_cards','promociones.gestionar'),('gift_card_movements','promociones.gestionar'),
    ('evaluations','clientes.gestionar'),('contact_messages','clientes.gestionar'),('settings','configuracion.gestionar')) v(t, p) loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.t);
    execute format('create policy admin on public.%I for all to authenticated using (public.has_perm(%L)) with check (public.has_perm(%L))', r.t, r.p, r.p);
  end loop;
end $$;
revoke insert, update, delete on public.gift_card_movements from authenticated;
create policy lee on public.session_lanes for select to authenticated using (public.has_perm('reservas.ver') or public.has_perm('asistencia.registrar'));
create policy lee on public.schedule_lanes for select to authenticated using (public.has_perm('reservas.ver'));

-- Datos personales: cada quien ve lo suyo; el personal, según permiso
grant select on public.profiles, public.role_permissions, public.students, public.bookings, public.booking_sessions, public.booking_discounts, public.payments, public.payment_proofs,
  public.memberships, public.tickets, public.attendance, public.evaluations, public.org_members, public.organizations, public.waitlist, public.rental_requests, public.notifications, public.audit_log to authenticated;
grant update (full_name, phone, rut, birthdate) on public.profiles to authenticated; -- nunca role, email ni active
grant insert (guardian_id, full_name, birthdate, relationship, notes) on public.students to authenticated;
grant update (full_name, birthdate, relationship, notes, active) on public.students to authenticated;

create policy propio on public.profiles for select to authenticated using (id = auth.uid() or public.has_perm('clientes.ver'));
create policy edita on public.profiles for update to authenticated using (id = auth.uid() or public.has_perm('clientes.gestionar')) with check (id = auth.uid() or public.has_perm('clientes.gestionar'));
create policy lee on public.role_permissions for select to authenticated using (public.my_role() <> 'cliente');
create policy roles on public.role_permissions for all to authenticated using (public.has_perm('usuarios.roles') and role <> 'superadmin') with check (public.has_perm('usuarios.roles') and role <> 'superadmin');
grant insert, delete on public.role_permissions to authenticated;
create policy lee on public.students for select to authenticated using (guardian_id = auth.uid() or public.has_perm('clientes.ver'));
create policy crea on public.students for insert to authenticated with check (guardian_id = auth.uid());
create policy edita on public.students for update to authenticated using (guardian_id = auth.uid() or public.has_perm('clientes.gestionar')) with check (guardian_id = auth.uid() or public.has_perm('clientes.gestionar'));

create policy lee on public.bookings for select to authenticated using (user_id = auth.uid() or public.has_perm('reservas.ver') or public.teaches_booking(id) or (organization_id is not null and public.manages_org(organization_id)));
create policy lee on public.booking_sessions for select to authenticated using (exists (select 1 from public.bookings b where b.id = booking_id));
create policy lee on public.booking_discounts for select to authenticated using (exists (select 1 from public.bookings b where b.id = booking_id));
create policy lee on public.payments for select to authenticated using (public.has_perm('pagos.ver') or exists (select 1 from public.bookings b where b.id = booking_id and (b.user_id = auth.uid() or public.manages_org(b.organization_id))));
create policy lee on public.payment_proofs for select to authenticated using (public.has_perm('pagos.ver') or exists (select 1 from public.bookings b where b.id = booking_id and b.user_id = auth.uid()));
create policy lee on public.memberships for select to authenticated using (user_id = auth.uid() or public.has_perm('reservas.ver'));
-- El token del QR es una llave de ingreso: no se expone en listados.
revoke select on public.tickets from authenticated;
grant select (id, booking_id, person_no) on public.tickets to authenticated;
create policy lee on public.tickets for select to authenticated using (exists (select 1 from public.bookings b where b.id = booking_id));
create policy lee on public.attendance for select to authenticated using (exists (select 1 from public.tickets t where t.id = ticket_id));
create policy lee on public.evaluations for select to authenticated using (public.has_perm('clientes.ver') or exists (select 1 from public.students s where s.id = student_id and s.guardian_id = auth.uid()));

create policy lee on public.organizations for select to authenticated using (public.manages_org(id) or exists (select 1 from public.org_members m where m.organization_id = organizations.id and m.user_id = auth.uid()));
create policy lee on public.org_members for select to authenticated using (user_id = auth.uid() or public.manages_org(organization_id) or public.has_perm('convenios.gestionar'));
grant insert (organization_id, full_name, email, rut, is_manager, status), update (full_name, email, rut, is_manager), delete on public.org_members to authenticated;
create policy crea on public.org_members for insert to authenticated with check (public.has_perm('convenios.gestionar') or (public.manages_org(organization_id) and not is_manager));
create policy edita on public.org_members for update to authenticated using (public.has_perm('convenios.gestionar')) with check (public.has_perm('convenios.gestionar'));
create policy borra on public.org_members for delete to authenticated using (public.has_perm('convenios.gestionar'));
create policy lee on public.org_payments for select to authenticated using (public.manages_org(organization_id));
create policy lee on public.waitlist for select to authenticated using (public.has_perm('reservas.ver'));
create policy lee on public.rental_requests for select to authenticated using (user_id = auth.uid() or public.has_perm('reservas.ver'));
create policy lee on public.notifications for select to authenticated using (public.has_perm('configuracion.gestionar'));
create policy lee on public.audit_log for select to authenticated using (public.has_perm('auditoria.ver'));

grant select on public.v_bookings, public.v_payments, public.v_memberships, public.v_roster, public.v_booking_sessions, public.v_students, public.v_evaluations, public.v_org_members to authenticated;

-- El código de convenio y las notas internas no se muestran a los trabajadores
revoke select on public.organizations from authenticated;
grant select (id, name, rut, contact_name, contact_email, contact_phone, starts_on, ends_on, payroll_deduction, active, created_at) on public.organizations to authenticated;
create function public.org_private(p_org uuid) returns table (join_code text, notes text) language plpgsql stable security definer set search_path = public as $$
begin
  if not manages_org(p_org) then perform require_perm('convenios.gestionar'); end if;
  return query select o.join_code, o.notes from organizations o where o.id = p_org;
end $$;

-- ───────────── Funciones invocables ─────────────
-- Auxiliares usadas por políticas y vistas (no exponen datos ajenos)
grant execute on function public.today_cl(), public.my_role(), public.has_perm(text), public.manages_org(uuid), public.my_active_org(), public.teaches_booking(uuid) to anon, authenticated;
-- Públicas
grant execute on function public.get_availability(date, date, uuid, uuid), public.quote_booking(jsonb), public.create_booking(jsonb), public.get_booking(uuid),
  public.cancel_booking(uuid, text), public.reschedule_booking(uuid, date, time), public.join_waitlist(uuid, text, text, text, int), public.submit_rental(jsonb), public.submit_contact(jsonb) to anon, authenticated;
-- Con sesión (cada una valida internamente el permiso)
grant execute on function public.link_my_records(), public.request_evaluation(uuid, date, text), public.request_org_membership(text, text), public.set_member_status(uuid, text),
  public.review_payment(uuid, text, int, text, text, boolean, text), public.check_in(text), public.mark_attendance(uuid, uuid, boolean), public.approve_rental(uuid, int[], date, int, text),
  public.reject_rental(uuid, text), public.publish_course(uuid, jsonb), public.generate_sessions(date, date), public.sync_schedule(uuid), public.add_special_date(date, text, time, time, text),
  public.remove_special_date(uuid), public.set_user_role(uuid, public.app_role), public.lane_board(date), public.dashboard(date, date), public.org_report(uuid, date), public.org_private(uuid) to authenticated;
grant execute on function public.org_private(uuid) to service_role;

-- ───────────── Storage privado, tiempo real y cron (según disponibilidad) ─────────────
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('comprobantes', 'comprobantes', false, 5242880, array['image/jpeg','image/png','application/pdf']) on conflict (id) do nothing;
    -- Sin política de escritura: solo el servidor (service_role) sube archivos tras validarlos.
    execute 'create policy comprobantes_personal on storage.objects for select to authenticated using (bucket_id = ''comprobantes'' and public.has_perm(''pagos.ver''))';
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then alter publication supabase_realtime add table public.sessions; end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('liberar-cupos-vencidos', '* * * * *', 'select public.expire_holds()');
    perform cron.schedule('generar-agenda', '15 7 * * *', 'select public.nightly()');
    perform cron.schedule('recordatorios', '*/15 * * * *', 'select public.enqueue_reminders()');
  end if;
end $$;

-- ═════════ 20270101000004_catalogo.sql ═════════
-- Catálogo REAL según "Catálogo de actividades" y "Propuesta de convenio".
-- Lo que los documentos no definen (cupos por carril, datos bancarios, políticas) queda SIN configurar a propósito.

insert into public.lanes (id, name) select g, 'Carril ' || g from generate_series(1, 6) g;

insert into public.activities (slug, name, tagline, description, image, color, min_age, max_age, requires_evaluation, convenio_only, bookable, enrollment_open, sort) values
('nado-libre','Nado libre','Entrena a tu ritmo','Elige tu horario y disfruta de la piscina según tus objetivos, con pase diario o plan mensual.','/img/piscina.jpg','#0077B6',null,null,false,false,true,true,1),
('escuela-formativa','Escuela formativa','Aprende y mejora','Formación para niños, jóvenes y adultos con autonomía en el agua, junto a profesor certificado.','/img/escuela.jpg','#062B49',6,null,true,false,true,true,2),
('cursos-intensivos','Cursos intensivos','Avanza en menos tiempo','Programas de clases concentradas para aprender desde cero o reforzar tus habilidades. Se habilitan por temporada.','/img/nado-vertical.jpg','#7C3AED',6,null,false,false,true,true,3),
('hidrogimnasia','Hidrogimnasia','Ejercicio de bajo impacto','Movimiento, resistencia y bienestar en nuestra piscina temperada.','/img/hidrogimnasia.jpg','#0E9384',null,null,false,false,true,true,4),
('agua-yoga','Agua yoga','Equilibrio y relajación','Respiración y movimiento para conectar cuerpo y mente. Guiada por Dania, de Lawen Domo. Sin experiencia previa.','/img/aguayoga.jpg','#C2578A',null,null,false,false,true,true,5),
('arriendo-de-carriles','Arriendo de carriles','Un espacio para tu grupo','Carriles exclusivos para clubes, equipos, instituciones y deportistas. Máximo 8 personas por carril.','/img/carriles.jpg','#475467',null,null,false,false,false,true,6),
('cursos-convenio','Cursos grupales de convenio','Exclusivo convenios','Clases grupales de 50 minutos para trabajadores con convenio.','/img/escuela.jpg','#4F46E5',null,null,false,true,true,true,7),
('clases-personalizadas','Clases personalizadas','Exclusivo convenios','Clases individuales de 50 minutos con profesor certificado, adaptadas a tu nivel, ritmo y objetivos.','/img/escuela.jpg','#9333EA',null,null,false,true,true,true,8),
('evento-hidrogimnasia','Evento de hidrogimnasia','Gratis para convenios','Primer sábado de cada mes. Ejercicios de bajo impacto con profesor guía y chocolate caliente o café de cortesía al finalizar.','/img/hidrogimnasia.jpg','#0E9384',null,null,false,true,true,true,9);

insert into public.plans (activity_id, code, name, description, highlight, kind, price, weekdays, choose_one_day, blocks_per_day, classes_count, convenio_only, sort)
select a.id, v.code, v.name, v.descr, v.hl, v.kind::public.plan_kind, v.price, v.days::int[], v.one, v.blocks, v.classes, v.conv, v.sort
from (values
 ('nado-libre','NL-1H','Pase 1 hora','Un ingreso de nado libre.',null,'pase',5000,'{1,2,3,4,5,6,7}',false,1,null::int,false,1),
 ('nado-libre','NL-2H','Pase 2 horas','Dos horas continuas.',null,'pase',8000,'{1,2,3,4,5,6,7}',false,2,null,false,2),
 ('nado-libre','NL-2X','2 veces por semana','Martes y jueves, horario fijo.','Rutina flexible','mensual',27000,'{2,4}',false,1,null,false,3),
 ('nado-libre','NL-3X','3 veces por semana','Lunes, miércoles y viernes, horario fijo.','Entrenamiento constante','mensual',37000,'{1,3,5}',false,1,null,false,4),
 ('nado-libre','NL-PRO','Plan PRO','Lunes a domingo, 1 hora al día.','Más completo','mensual',59000,'{1,2,3,4,5,6,7}',false,1,null,false,5),
 ('nado-libre','NL-FDS1','Fin de semana · Modalidad 1','Una hora el sábado y una hora el domingo, horario fijo.',null,'mensual',30000,'{6,7}',false,1,null,false,6),
 ('nado-libre','NL-FDS2','Fin de semana · Modalidad 2','Dos horas continuas el sábado o el domingo.',null,'mensual',30000,'{6,7}',true,2,null,false,7),
 ('nado-libre','NL-FDSPRO','Fin de semana PRO','Dos horas el sábado y dos horas el domingo.','Más tiempo en el agua','mensual',55000,'{6,7}',false,2,null,false,8),
 ('escuela-formativa','EF-2X','2 veces por semana','Martes y jueves, junto a profesor certificado.',null,'mensual',25000,'{2,4}',false,1,null,false,1),
 ('escuela-formativa','EF-3X','3 veces por semana','Lunes, miércoles y viernes, junto a profesor certificado.',null,'mensual',35000,'{1,3,5}',false,1,null,false,2),
 ('cursos-intensivos','CI-5','Curso intensivo · 5 clases','Cinco clases de 50 minutos junto a profesores certificados.',null,'curso',47000,'{1,2,3,4,5}',false,1,5,false,1),
 ('hidrogimnasia','HG-1','Clase individual','Según disponibilidad.',null,'pase',5000,'{1,2,3,4,5}',false,1,null,false,1),
 ('hidrogimnasia','HG-8','8 clases','Martes y jueves.',null,'paquete',25000,'{2,4}',false,1,8,false,2),
 ('hidrogimnasia','HG-12','12 clases','Lunes, miércoles y viernes.',null,'paquete',35000,'{1,3,5}',false,1,12,false,3),
 ('agua-yoga','AY-1','Clase individual','Reserva previa.',null,'pase',7000,'{6}',false,1,null,false,1),
 ('agua-yoga','AY-4','Plan mensual · 4 clases','Todos los sábados.',null,'paquete',25000,'{6}',false,1,4,false,2),
 ('nado-libre','CV-2X','Convenio · 2 veces por semana','Martes y jueves, horario fijo.','Tarifa convenio','mensual',25000,'{2,4}',false,1,null,true,20),
 ('nado-libre','CV-3X','Convenio · 3 veces por semana','Lunes, miércoles y viernes, horario fijo.','Tarifa convenio','mensual',35000,'{1,3,5}',false,1,null,true,21),
 ('nado-libre','CV-FULL','Convenio · Plan FULL','Lunes a domingo, 1 hora diaria.','Tarifa convenio','mensual',56000,'{1,2,3,4,5,6,7}',false,1,null,true,22),
 ('cursos-convenio','CV-G1','1 clase grupal','50 minutos.',null,'pase',10000,'{1,2,3,4,5}',false,1,null,true,1),
 ('cursos-convenio','CV-G5','5 clases grupales','Lunes a viernes.',null,'paquete',40000,'{1,2,3,4,5}',false,1,5,true,2),
 ('cursos-convenio','CV-G10','10 clases grupales','Lunes a viernes.',null,'paquete',70000,'{1,2,3,4,5}',false,1,10,true,3),
 ('clases-personalizadas','CV-P1','1 clase personalizada','50 minutos.',null,'pase',20000,'{1,2,3,4,5}',false,1,null,true,1),
 ('clases-personalizadas','CV-P5','5 clases personalizadas','50 minutos cada clase.',null,'paquete',90000,'{1,2,3,4,5}',false,1,5,true,2),
 ('evento-hidrogimnasia','CV-EV','Entrada al evento','Primer sábado del mes, sujeto a disponibilidad.','Gratis','evento',0,'{6}',false,1,null,true,1)
) v(slug, code, name, descr, hl, kind, price, days, one, blocks, classes, conv, sort) join public.activities a on a.slug = v.slug;

insert into public.rental_rates (min_lanes, max_lanes, weekly_frequency, price_per_lane) values (1,1,1,35000),(1,1,2,30000),(2,null,1,28000),(2,null,2,25000);

-- Horarios del catálogo
insert into public.schedules (activity_id, label, weekdays, on_holidays, start_time, end_time)
select a.id, null::text, '{1,2,3,4,5}'::int[], false, t::time, t::time + interval '1 hour' from public.activities a,
  unnest(array['06:30','07:40','08:50','10:00','11:10','12:20','13:30','14:40','15:50','17:00','18:10','19:20']) t where a.slug = 'nado-libre'
union all
select a.id, null, '{6,7}'::int[], true, t::time, t::time + interval '1 hour' from public.activities a, unnest(array['09:00','10:10','11:20','12:30']) t where a.slug = 'nado-libre'
union all select id, null::text, '{1,2,3,4,5}'::int[], false, '11:00'::time, '12:00'::time from public.activities where slug = 'hidrogimnasia'
union all select id, null, '{6}'::int[], false, '11:20'::time, '12:20'::time from public.activities where slug = 'agua-yoga';

-- Escuela formativa. OJO: los documentos se contradicen para las 19:00 (ver docs/CONTRADICCIONES.md).
-- 19:00 queda abierto desde los 6 años (cubre ambas versiones) hasta que el centro lo defina en Calendario > Horarios.
insert into public.schedules (activity_id, label, weekdays, start_time, end_time, min_age, max_age)
select a.id, v.* from public.activities a, (values
  ('Infantil (6 a 14 años)', '{1,2,3,4,5}'::int[], '18:00'::time, '18:50'::time, 6, 14),
  ('19:00 – edad por confirmar', '{1,2,3,4,5}', '19:00', '19:50', 6, null),
  ('Jóvenes y adultos (15+)', '{1,2,3,4,5}', '13:00', '13:50', 15, null)) v where a.slug = 'escuela-formativa';

-- Parámetros. value null = sin definir por el centro.
insert into public.settings (key, value, label, description, is_public) values
('bank', null, 'Datos bancarios', 'Titular, RUT, banco, tipo y número de cuenta, correo. Mientras estén vacíos no se aceptan reservas con transferencia.', false),
('hold_minutes', '15', 'Minutos de retención del cupo', 'Tiempo para adjuntar el comprobante.', true),
('last_spots_threshold', '3', 'Umbral de últimos cupos', 'Desde cuántos cupos restantes se muestra en naranja.', true),
('max_people_per_booking', '10', 'Máximo de personas por reserva', null, true),
('booking_horizon_days', '30', 'Días de anticipación para reservar', null, true),
('rental_max_per_lane', '8', 'Máximo de personas por carril arrendado', 'Según catálogo.', true),
('double_block_max_gap_minutes', null, 'Intervalo máximo entre bloques (pase de 2 horas)', 'Minutos de separación tolerados entre dos bloques para considerarlos continuos. Vacío = modalidad de 2 horas deshabilitada en línea.', true),
('double_block_note', null, 'Indicación para el intervalo entre bloques', 'Qué hace el nadador entre un bloque y otro. Se muestra al reservar.', true),
('cancel_hours_before', null, 'Horas mínimas para cancelar en línea', 'Vacío = el cliente debe contactar al centro.', true),
('reschedule_hours_before', null, 'Horas mínimas para reagendar en línea', 'Vacío = el cliente debe contactar al centro.', true),
('cancellation_policy', null, 'Texto de la política de cancelación', 'Se muestra antes de pagar.', true),
('checkin_minutes_before', null, 'Minutos de anticipación para ingresar con QR', 'Vacío = se acepta durante todo el día hasta el término de la sesión.', false),
('reminder_hours_before', '24', 'Horas de anticipación del recordatorio', null, false),
('renewal_notice_days', '5', 'Días de aviso antes del vencimiento', null, false),
('rental_rate_note', null, 'Aclaración de tarifas de arriendo', 'El catálogo no precisa si el valor es por sesión o por mes.', true);

-- ═════════ 20270101000005_ubicacion.sql ═════════
-- Ubicación y contacto en un solo dato público, editable en Configuración.
-- lat y lng parten vacíos: el centro debe ingresar el punto exacto. Mientras falte, el sitio no muestra mapa ni rutas.
insert into public.settings (key, value, label, description, is_public) values
('contact', jsonb_build_object(
  'address', 'Camino Quilacura, km 8, Lautaro', 'region', 'Región de La Araucanía, Chile',
  'lat', null, 'lng', null, 'maps_url', null, 'waze_url', null, 'embed_url', null,
  'whatsapp', '56987830972', 'instagram', 'pronatacion_pioneros', 'directions', null),
 'Ubicación y contacto', 'Dirección, punto en el mapa, WhatsApp e Instagram que se muestran en todo el sitio y en los correos.', true)
on conflict (key) do nothing;

-- ═════════ 20270101000006_punto_exacto.sql ═════════
-- Punto exacto entregado por el centro: ficha "Pronatación Pioneros Lautaro" en Google Maps (https://maps.app.goo.gl/L7eKMuRD2TFVKtLu7).
-- Solo se aplica si nadie ha ingresado otro punto desde Configuración.
update public.settings set updated_at = now(), value = value || jsonb_build_object(
  'lat', -38.5917763, 'lng', -72.3910364, 'maps_url', 'https://maps.app.goo.gl/L7eKMuRD2TFVKtLu7',
  'embed_url', 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d25000!2d-72.3910364!3d-38.5917763!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x966b35000e3678d7%3A0x408b27d171335a2f!2sPronataci%C3%B3n%20Pioneros%20Lautaro!5e0!3m2!1ses-419!2scl')
where key = 'contact' and value->>'lat' is null and value->>'lng' is null;

-- ═════════ 20270101000007_verano.sql ═════════
-- Cursos de verano + implementos de uso obligatorio.
-- Solo agrega: no elimina ni cambia tarifas, reservas ni horarios de otros servicios.
-- Fechas de la temporada y cupos quedan SIN definir a propósito: los ingresa el centro en Administración → Cursos de verano.

alter table public.activities add column if not exists season text check (season in ('grupal','personalizado'));
comment on column public.activities.season is 'Curso de temporada: solo se publica mientras la temporada (settings.season) está activa y con fechas.';
alter table public.bookings add column if not exists guardian_relationship text, add column if not exists gear_accepted_at timestamptz;
comment on column public.bookings.guardian_relationship is 'Parentesco del apoderado (datos en contact_*) cuando el alumno es menor de edad.';
comment on column public.bookings.gear_accepted_at is 'Momento en que se declaró conocer los implementos de uso obligatorio.';

insert into public.settings (key, value, label, description, is_public) values
('season', '{"active": true, "name": "Verano 2027", "starts_on": null, "ends_on": null}', 'Cursos de verano', 'Temporada: se edita en Cursos de verano.', true),
('gear', '{"title": "¿Todo listo para entrar al agua?", "subtitle": "Para disfrutar de una experiencia cómoda y segura, recuerda traer tus implementos de uso obligatorio.", "closing": "¡Prepara tus implementos y nos vemos en el agua!",
  "items": [{"icon": "gorro", "name": "Gorro de natación", "text": "Ayuda a mantener la higiene de nuestra piscina.", "active": true},
            {"icon": "lentes", "name": "Lentes de natación", "text": "Protege tus ojos y disfruta de una mejor visión bajo el agua.", "active": true},
            {"icon": "sandalias", "name": "Hawaianas o sandalias", "text": "Úsalas en las zonas de circulación fuera de la piscina.", "active": true}],
  "also": ["Traje de baño", "Toalla", "Hidratación"]}', 'Implementos de uso obligatorio', 'Se edita en Cursos de verano → Implementos.', true)
on conflict (key) do nothing;

insert into public.activities (slug, name, tagline, description, image, color, min_age, season, sort) values
('verano-grupal', 'Curso grupal de verano', 'Desde los 6 años, sin conocimientos previos', 'Aprende a nadar en grupo junto a nuestros profesores. No necesitas conocimientos previos.', '/img/escuela.jpg', '#D98A00', 6, 'grupal', -1),
('verano-personalizado', 'Curso personalizado de verano', 'Desde los 3 años, atención individual', 'Atención individual, acompañamiento personalizado y aprendizaje adaptado al ritmo de cada alumno.', '/img/escuela.jpg', '#0891B2', 3, 'personalizado', 0)
on conflict (slug) do nothing;

insert into public.plans (activity_id, code, name, description, kind, price, weekdays, classes_count, sort)
select a.id, v.code, v.name, v.descr, v.kind::public.plan_kind, v.price, '{1,2,3,4,5}', v.n, v.sort from (values
 ('verano-grupal','VG-1','1 clase','Una clase de 50 minutos.','pase',10000,1,1),
 ('verano-grupal','VG-5','5 clases','Cinco clases de 50 minutos, de lunes a viernes en días hábiles consecutivos.','paquete',35000,5,2),
 ('verano-grupal','VG-10','10 clases','Diez clases de 50 minutos, de lunes a viernes en días hábiles consecutivos.','paquete',60000,10,3),
 ('verano-personalizado','VP-1','1 clase','Una clase individual de 50 minutos.','pase',20000,1,1),
 ('verano-personalizado','VP-5','5 clases','Cinco clases individuales de 50 minutos, de lunes a viernes en días hábiles consecutivos.','paquete',90000,5,2)
) v(slug, code, name, descr, kind, price, n, sort) join public.activities a on a.slug = v.slug on conflict (code) do nothing;

insert into public.schedules (activity_id, weekdays, start_time, end_time)
select a.id, '{1,2,3,4,5}', t::time, t::time + interval '50 minutes' from public.activities a, unnest(array['12:00','14:00','16:00','17:00','18:00']) t
where a.season is not null and not exists (select 1 from public.schedules s where s.activity_id = a.id);

-- ───────────── Reglas ─────────────
-- Rango de la temporada; nulo si está desactivada o sin fechas (entonces no se genera ninguna sesión).
create function public.season_range() returns daterange language sql stable security definer set search_path = public as $$
  select case when coalesce((v->>'active')::boolean, false) and v->>'starts_on' is not null and v->>'ends_on' is not null
    then daterange((v->>'starts_on')::date, (v->>'ends_on')::date, '[]') end from (select setting('season') v) x $$;

create function public.gear_required() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from jsonb_array_elements(case when jsonb_typeof(setting('gear')->'items') = 'array' then setting('gear')->'items' else '[]' end) i where coalesce((i->>'active')::boolean, true)) $$;

create or replace function public.generate_sessions_internal(p_from date, p_to date, p_schedule uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; l record; v_id uuid; n int := 0; conflicts jsonb := '[]'; v_season daterange := season_range();
begin
  perform set_config('app.skip_audit', '1', true);
  for r in
    select sc.*, d::date as d from schedules sc join activities a on a.id = sc.activity_id
    cross join generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
    where sc.active and (a.season is null or d::date <@ v_season) and (p_schedule is null or sc.id = p_schedule)
      and (sc.valid_from is null or d::date >= sc.valid_from) and (sc.valid_until is null or d::date <= sc.valid_until)
      and case when is_holiday(d::date) then sc.on_holidays else extract(isodow from d)::int = any(sc.weekdays) end
      and (sc.week_of_month is null or ceil(extract(day from d) / 7.0) = sc.week_of_month)
      and not exists (select 1 from sessions x where x.schedule_id = sc.id and x.date = d::date)
    order by d, sc.start_time, a.sort
  loop
    begin
      insert into sessions (activity_id, schedule_id, course_id, date, start_time, end_time, starts_at, ends_at, status, min_age, max_age, instructor_id)
      values (r.activity_id, r.id, r.course_id, r.d, r.start_time, r.end_time, now(), now(),
              case when closure_covers(r.d, r.start_time, r.end_time) then 'bloqueada' else 'programada' end::session_status,
              r.min_age, r.max_age, r.instructor_id)
      returning id into v_id;
      n := n + 1;
    exception when unique_violation then
      conflicts := conflicts || jsonb_build_object('date', r.d, 'time', r.start_time, 'reason', 'Ya existe una sesión de la misma actividad a esa hora');
      continue;
    end;
    for l in select * from schedule_lanes where schedule_id = r.id loop
      begin
        insert into session_lanes (session_id, lane_id, capacity, instructor_id, period)
        values (v_id, l.lane_id, l.capacity, l.instructor_id, 'empty');
      exception when exclusion_violation then
        conflicts := conflicts || jsonb_build_object('date', r.d, 'time', r.start_time, 'lane', l.lane_id, 'reason', 'Carril ocupado por otra actividad');
      end;
    end loop;
  end loop;
  return jsonb_build_object('created', n, 'conflicts', conflicts);
end $$;

create or replace function public.sync_schedule(p_schedule uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_to date; v_from date := today_cl() + 1; v_kept int; res jsonb;
begin
  perform require_perm('catalogo.gestionar');
  perform set_config('app.skip_audit', '1', true);
  select max(date) into v_to from sessions;
  -- Los cursos de temporada se publican de una vez hasta el último día, incluido hoy si la temporada ya comenzó.
  if exists (select 1 from schedules s join activities a on a.id = s.activity_id where s.id = p_schedule and a.season is not null) then
    v_from := today_cl(); v_to := greatest(upper(season_range()) - 1, today_cl());
  end if;
  delete from sessions s where s.schedule_id = p_schedule and s.date >= v_from and s.starts_at > now() and not s.is_manual
    and not exists (select 1 from booking_sessions b where b.session_id = s.id)
    and not exists (select 1 from waitlist w where w.session_id = s.id);
  select count(*) into v_kept from sessions where schedule_id = p_schedule and date >= v_from and starts_at > now();
  res := generate_sessions_internal(v_from, coalesce(v_to, today_cl() + 120), p_schedule);
  return res || jsonb_build_object('kept', v_kept);
end $$;

-- Al eliminar un horario se retiran sus sesiones futuras sin reservas: antes quedaban publicadas sin horario de origen.
create function public.schedule_cleanup() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from sessions s where s.schedule_id = old.id and s.starts_at > now() and not s.is_manual
    and not exists (select 1 from booking_sessions b where b.session_id = s.id) and not exists (select 1 from waitlist w where w.session_id = s.id);
  return old;
end $$;
create trigger schedule_cleanup before delete on public.schedules for each row execute function public.schedule_cleanup();

-- Activa, desactiva o cambia las fechas de la temporada y republica sus sesiones. Las que tienen inscritos nunca se borran.
create function public.save_season(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_active boolean := coalesce((p->>'active')::boolean, false); v_name text := trim(coalesce(p->>'name', '')); v_from date := nullif(p->>'starts_on', '')::date; v_to date := nullif(p->>'ends_on', '')::date;
  r record; res jsonb; v_created int := 0; v_kept int := 0; v_conf jsonb := '[]';
begin
  perform require_perm('catalogo.gestionar');
  if length(v_name) not between 3 and 40 then perform fail('Ingresa el nombre de la temporada, por ejemplo Verano 2027.'); end if;
  if (v_from is null) <> (v_to is null) then perform fail('Ingresa la fecha de inicio y la de término, o deja ambas vacías.'); end if;
  if v_to < v_from then perform fail('La fecha de término debe ser posterior al inicio.'); end if;
  if v_to - v_from > 200 then perform fail('La temporada no puede durar más de 200 días. Revisa el año de las fechas.'); end if;
  update settings set value = jsonb_build_object('active', v_active, 'name', v_name, 'starts_on', v_from, 'ends_on', v_to), updated_at = now() where key = 'season';
  update activities set is_public = v_active, enrollment_open = v_active where season is not null;
  for r in select sc.id from schedules sc join activities a on a.id = sc.activity_id where a.season is not null order by a.sort, sc.start_time loop
    res := sync_schedule(r.id); v_created := v_created + (res->>'created')::int; v_kept := v_kept + (res->>'kept')::int; v_conf := v_conf || (res->'conflicts');
  end loop;
  return jsonb_build_object('created', v_created, 'kept', v_kept, 'conflicts', v_conf);
end $$;

-- "Últimos cupos" en cursos de temporada exige que ya haya inscritos: un cupo único por bloque no es urgencia.
create or replace function public.get_availability(p_from date, p_to date, p_activity uuid default null, p_course uuid default null)
returns table (session_id uuid, activity_id uuid, date date, start_time time, end_time time,
               capacity int, remaining int, state text, min_age int, max_age int)
language sql stable security definer set search_path = public as $$
  with s as (
    select s.*, a.enrollment_open, a.season,
      (select sum(sl.capacity)::int from session_lanes sl join lanes l on l.id = sl.lane_id where sl.session_id = s.id and sl.active and l.active) cap,
      session_remaining(s.id) rem
    from sessions s join activities a on a.id = s.activity_id
    where s.date between greatest(p_from, today_cl()) and least(p_to, p_from + 62)
      and s.status <> 'cancelada' and s.rental_id is null
      and (p_activity is null or s.activity_id = p_activity)
      and case when p_course is null then s.course_id is null else s.course_id = p_course end
      and (not a.convenio_only or my_active_org() is not null or has_perm('reservas.gestionar')))
  select id, s.activity_id, s.date, s.start_time, s.end_time, coalesce(cap, 0), rem,
    case when status = 'bloqueada' or starts_at <= now() or not enrollment_open then 'cerrado'
         when cap is null then 'sin_configurar'
         when rem = 0 then 'agotado'
         when rem <= coalesce(setting_int('last_spots_threshold'), 3) and (season is null or rem < cap) then 'ultimos'
         else 'disponible' end,
    s.min_age, s.max_age
  from s order by s.date, s.start_time $$;

-- Disponibilidad real por plan y horario: primera fecha desde la que TODAS las clases del plan tienen cupo.
create function public.season_availability(p_from date default null)
returns table (activity_id uuid, plan_id uuid, start_time time, end_time time, next_start date, remaining int, state text)
language sql stable security definer set search_path = public as $$
  with x as materialized (
    select x.id, x.activity_id, x.date, x.start_time from sessions x join activities a on a.id = x.activity_id
    where a.season is not null and x.status = 'programada' and x.course_id is null and x.rental_id is null
      and x.starts_at > now() and x.date >= coalesce(p_from, today_cl()) and x.date <@ (select season_range())),
  t as (select bs.session_id, bs.lane_id, sum(bs.people)::int n from booking_sessions bs join bookings b on b.id = bs.booking_id
    where bs.session_id in (select id from x) and is_occupying(b.status, b.expires_at) group by 1, 2),
  -- Mismo cálculo que session_remaining, pero de una vez para toda la temporada.
  c as (select sl.session_id, sum(sl.capacity)::int cap, sum(greatest(sl.capacity - coalesce(t.n, 0), 0))::int rem from session_lanes sl join lanes l on l.id = sl.lane_id and l.active
    left join t on t.session_id = sl.session_id and t.lane_id = sl.lane_id where sl.active and sl.session_id in (select id from x) group by 1),
  s as materialized (select x.activity_id, x.date, x.start_time, c.cap, coalesce(c.rem, 0) rem, row_number() over (partition by x.activity_id, x.start_time order by x.date) rn from x left join c on c.session_id = x.id),
  k as (
    select p.id plan_id, f.start_time, f.date, min(n.rem) rem, bool_or(n.rem < coalesce(n.cap, 0)) used
    from plans p join s f on f.activity_id = p.activity_id
      join s n on n.activity_id = f.activity_id and n.start_time = f.start_time and n.rn between f.rn and f.rn + coalesce(p.classes_count, 1) - 1
    where p.active group by p.id, f.start_time, f.date, p.classes_count having count(*) = coalesce(p.classes_count, 1) and min(n.rem) > 0),
  b as (select distinct on (plan_id, start_time) * from k order by plan_id, start_time, date)
  select a.id, p.id, h.start_time, h.end_time, b.date, coalesce(b.rem, 0),
    case when not exists (select 1 from s where s.activity_id = a.id and s.start_time = h.start_time and s.cap is not null) then 'sin_configurar'
         when b.date is null then 'agotado'
         when b.used and b.rem <= coalesce(setting_int('last_spots_threshold'), 3) then 'ultimos' else 'disponible' end
  from activities a join plans p on p.activity_id = a.id and p.active
    join (select sc.activity_id aid, sc.start_time, min(sc.end_time) end_time from schedules sc where sc.active and sc.course_id is null group by 1, 2) h on h.aid = a.id
    left join b on b.plan_id = p.id and b.start_time = h.start_time
  where a.season is not null and a.is_public and a.enrollment_open order by a.sort, a.season, p.sort, h.start_time $$;

-- ───────────── Reservas ─────────────
create or replace function public.create_booking(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pl plans; a activities; v_rel text := nullif(left(trim(p->>'relationship'), 40), ''); v_gear boolean := coalesce((p->>'gear_accepted')::boolean, false); v_staff boolean := coalesce(p->>'source', 'web') <> 'web'; v_people int := coalesce((p->>'people')::int, 1);
  v_email text := lower(trim(p->>'email')); v_name text := trim(p->>'name'); v_phone text := trim(p->>'phone');
  v_part text; v_age int := (p->>'age')::int; v_student students; v_org uuid; v_ids uuid[]; v_first date; v_last date;
  v_unit int; v_disc jsonb; v_sum int; v_total int; v_gc gift_cards; v_gift int := 0; v_method text := coalesce(p->>'payment_method', 'transferencia');
  b bookings; v_id uuid; r record; v_hold int; v_idem uuid := (p->>'idempotency_key')::uuid; v_bad record;
begin
  if v_staff then perform require_perm('reservas.gestionar'); end if;
  if length(coalesce(v_name, '')) not between 3 and 120 then perform fail('Ingresa el nombre completo.'); end if;
  if coalesce(v_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 160 then perform fail('Ingresa un correo válido.'); end if;
  if length(regexp_replace(coalesce(v_phone, ''), '\D', '', 'g')) not between 8 and 15 then perform fail('Ingresa un teléfono válido.'); end if;
  if v_people not between 1 and coalesce(setting_int('max_people_per_booking'), 10) then perform fail('Cantidad de personas no permitida.'); end if;

  -- Serializa intentos del mismo cliente: evita dobles clics y reservas duplicadas simultáneas.
  perform pg_advisory_xact_lock(hashtextextended('reserva:' || v_email, 0));
  if v_idem is not null then
    select * into b from bookings where idempotency_key = v_idem;
    if found then return jsonb_build_object('token', b.public_token, 'code', b.code, 'status', b.status, 'id', b.id); end if;
  end if;
  perform expire_holds();

  select * into pl from plans where id = (p->>'plan_id')::uuid;
  if not found then perform fail('El plan no existe.'); end if;
  select * into a from activities where id = pl.activity_id;
  if (p->>'student_id') is not null then
    select * into v_student from students where id = (p->>'student_id')::uuid;
    v_age := extract(year from age(today_cl(), v_student.birthdate))::int;
    v_people := 1; v_rel := coalesce(v_rel, v_student.relationship);
  end if;
  -- Cursos de temporada: cada inscripción corresponde a un alumno identificado, con su apoderado si es menor de edad.
  if a.season is not null then
    if v_people > 1 then perform fail('Cada alumno se inscribe por separado: haz una reserva por persona.'); end if;
    if v_student.id is null and length(coalesce(trim(p->>'participant_name'), '')) < 3 then perform fail('Ingresa el nombre del alumno.'); end if;
    if v_age is null then perform fail('Ingresa la edad del alumno.'); end if;
    if v_age < coalesce(a.min_age, 0) then perform fail('Este curso es desde los ' || a.min_age || ' años.'); end if;
    if v_age < 18 and v_rel is null then perform fail('Indica quién es el apoderado del alumno.'); end if;
    if v_age >= 18 then v_rel := null; end if;
  end if;
  -- Declaración de implementos: la exige el servidor, no solo la pantalla.
  if not v_staff and gear_required() and not v_gear then perform fail('Confirma que conoces los implementos de uso obligatorio.'); end if;
  v_org := check_eligibility(pl, v_student.id, v_staff, v_age);
  if v_org is not null and v_people > 1 then perform fail('El beneficio de convenio es personal: una persona por reserva.'); end if;
  if pl.kind = 'curso' and not v_staff and not coalesce((select enrollment_open from courses where id = (p->>'course_id')::uuid and plan_id = pl.id), false) then
    perform fail('Las inscripciones de este curso están cerradas.');
  end if;
  if not v_staff and pl.kind <> 'curso' and a.season is null and (p->>'date')::date > today_cl() + coalesce(setting_int('booking_horizon_days'), 30) then
    perform fail('Todavía no se puede reservar con tanta anticipación.');
  end if;
  v_part := coalesce(v_student.full_name, nullif(trim(p->>'participant_name'), ''), v_name);
  if not v_staff and (select count(*) from bookings where lower(contact_email) = v_email and status = 'pendiente_pago' and expires_at > now()) >= 3 then
    perform fail('Tienes 3 reservas esperando pago. Completa o cancela alguna antes de crear otra.');
  end if;

  -- Resolver, validar y BLOQUEAR todas las sesiones en orden estable (evita interbloqueos).
  select array_agg(x.session_id order by x.session_id) filter (where x.session_id is not null), min(x.date), max(x.date)
    into v_ids, v_first, v_last
    from resolve_sessions(pl, (p->>'course_id')::uuid, (p->>'date')::date, (p->>'time')::time, (p->>'time_weekend')::time, v_age) x;
  if v_ids is null then perform fail('No hay sesiones disponibles para esa selección.'); end if;
  select * into v_bad from resolve_sessions(pl, (p->>'course_id')::uuid, (p->>'date')::date, (p->>'time')::time, (p->>'time_weekend')::time, v_age) x
    where x.problem is not null and (x.session_id is not null or pl.kind in ('pase','evento')) limit 1;
  if found and not (v_staff and v_bad.session_id is not null) then perform fail(v_bad.problem || '.'); end if;
  perform 1 from sessions where id = any(v_ids) order by id for update;

  select s.date, s.start_time into r from booking_sessions bs join bookings x on x.id = bs.booking_id join sessions s on s.id = bs.session_id
    where bs.session_id = any(v_ids) and lower(x.contact_email) = v_email and lower(x.participant_name) = lower(v_part) and is_occupying(x.status, x.expires_at) limit 1;
  if found then perform fail(v_part || ' ya tiene una reserva el ' || to_char(r.date, 'DD-MM-YYYY') || ' a las ' || to_char(r.start_time, 'HH24:MI') || '.'); end if;

  v_unit := unit_price(pl, (p->>'course_id')::uuid);
  v_disc := compute_discounts(pl, v_unit, v_people, p->>'coupon', v_email, v_org, true);
  select coalesce(sum((x->>'amount')::int), 0) into v_sum from jsonb_array_elements(v_disc) x;
  v_total := v_unit * v_people - v_sum;
  if nullif(trim(p->>'gift_card'), '') is not null and v_total > 0 then
    select * into v_gc from gift_cards where code = upper(trim(p->>'gift_card')) and active and (expires_on is null or expires_on >= today_cl()) for update;
    if not found or v_gc.balance = 0 then perform fail('La gift card no es válida o no tiene saldo.'); end if;
    v_gift := least(v_gc.balance, v_total);
    v_total := v_total - v_gift;
  end if;

  if v_total = 0 then v_method := case when v_gift > 0 then 'gift_card' else 'cortesia' end;
  elsif v_method = 'planilla' then
    if v_org is null or not (select payroll_deduction from organizations where id = v_org) then perform fail('El descuento por planilla no está habilitado para tu convenio.'); end if;
  elsif v_method = 'efectivo' and not v_staff then perform fail('Medio de pago no disponible.');
  elsif v_method not in ('transferencia','efectivo') then perform fail('Medio de pago no disponible.');
  end if;
  if v_method = 'transferencia' and not v_staff and coalesce(setting('bank')->>'account_number', '') = '' then
    perform fail('El pago por transferencia aún no está habilitado. Escríbenos por WhatsApp para coordinar tu reserva.');
  end if;
  v_hold := coalesce(case when v_staff then (p->>'hold_minutes')::int end, setting_int('hold_minutes'), 15);

  insert into bookings (code, user_id, student_id, organization_id, activity_id, plan_id, course_id, contact_name, contact_email, contact_phone,
      participant_name, participant_age, people, payment_method, subtotal, discount, gift_applied, gift_card_id, total, expires_at,
      period_start, period_end, start_time, start_time_weekend, source, notes, idempotency_key, created_by, guardian_relationship, gear_accepted_at)
  values (new_booking_code(), case when v_staff then (select id from profiles where lower(email) = v_email limit 1) else auth.uid() end,
      v_student.id, v_org, pl.activity_id, pl.id, (p->>'course_id')::uuid, v_name, v_email, v_phone, v_part, v_age, v_people, v_method,
      v_unit * v_people, v_sum, v_gift, case when v_gift > 0 then v_gc.id end, v_total,
      case when v_method = 'planilla' then null else now() + make_interval(mins => least(v_hold, 4320)) end,
      case when pl.kind = 'mensual' then (p->>'date')::date else v_first end,
      case when pl.kind = 'mensual' then ((p->>'date')::date + interval '1 month')::date - 1 else v_last end,
      (p->>'time')::time, (p->>'time_weekend')::time, coalesce(p->>'source', 'web'), left(p->>'notes', 500), v_idem, auth.uid(), v_rel, case when v_gear then now() end)
  returning * into b;
  foreach v_id in array v_ids loop perform allocate(b.id, v_id, v_people); end loop;
  insert into booking_discounts (booking_id, promotion_id, description, amount)
    select b.id, (x->>'promotion_id')::uuid, x->>'description', (x->>'amount')::int from jsonb_array_elements(v_disc) x;
  if v_gift > 0 then
    update gift_cards set balance = balance - v_gift where id = v_gc.id;
    insert into gift_card_movements (gift_card_id, booking_id, amount, reason) values (v_gc.id, b.id, -v_gift, 'Uso en reserva ' || b.code);
  end if;
  perform touch_sessions_of(b.id);

  if v_total = 0 then
    insert into payments (booking_id, method, amount, verified_amount, status, reviewed_at) values (b.id, v_method, 0, 0, 'aprobado', now());
    perform confirm_booking_internal(b.id);
  elsif v_method = 'planilla' then
    update bookings set status = 'pendiente_validacion' where id = b.id;
    insert into payments (booking_id, method, amount) values (b.id, 'planilla', v_total);
    perform notify(v_email, 'reserva_creada', booking_payload(b.id));
  else
    perform notify(v_email, 'reserva_creada', booking_payload(b.id));
    if v_staff and coalesce((p->>'confirm')::boolean, false) then
      perform review_payment(b.id, 'aprobar', v_total, p->>'reference', null, false, v_method);
    end if;
  end if;
  select * into b from bookings where id = b.id;
  return jsonb_build_object('token', b.public_token, 'code', b.code, 'status', b.status, 'id', b.id);
end $$;

create or replace function public.booking_payload(p uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', b.code, 'token', b.public_token, 'name', b.contact_name, 'activity', a.name, 'plan', coalesce(c.name, pl.name),
    'total', b.total, 'people', b.people, 'expires_at', b.expires_at, 'reason', b.status_reason, 'participant', b.participant_name,
    'classes', (select jsonb_agg(jsonb_build_object('date', x.date, 'start', to_char(x.start_time, 'HH24:MI')) order by x.date, x.start_time) from (select distinct s.date, s.start_time
      from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id and pl.kind in ('paquete','curso')) x),
    'date', (select min(s.starts_at) from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id))
  from bookings b join activities a on a.id = b.activity_id left join plans pl on pl.id = b.plan_id left join courses c on c.id = b.course_id where b.id = p $$;

create or replace function public.get_booking(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b bookings; v_status text;
begin
  select * into b from bookings where public_token = p_token;
  if not found then return null; end if;
  v_status := case when b.status = 'pendiente_pago' and b.expires_at <= now() then 'expirada' else b.status::text end;
  return jsonb_build_object('id', b.id, 'code', b.code, 'token', b.public_token, 'status', v_status, 'status_reason', b.status_reason,
    'contact_name', b.contact_name, 'participant_name', b.participant_name, 'people', b.people, 'subtotal', b.subtotal, 'discount', b.discount,
    'gift_applied', b.gift_applied, 'total', b.total, 'expires_at', b.expires_at, 'payment_method', b.payment_method, 'server_now', now(),
    'activity', (select name from activities where id = b.activity_id), 'plan', coalesce((select name from courses where id = b.course_id), (select name from plans where id = b.plan_id), 'Arriendo de carriles'),
    'kind', (select kind from plans where id = b.plan_id), 'period_start', b.period_start, 'period_end', b.period_end,
    'can_cancel', v_status = 'pendiente_pago' or (v_status in ('confirmada','pendiente_validacion') and policy_allows(b.id, 'cancel_hours_before')),
    'can_reschedule', v_status = 'confirmada' and policy_allows(b.id, 'reschedule_hours_before') and (select kind = 'pase' from plans where id = b.plan_id),
    'activity_id', b.activity_id, 'season', (select season from activities where id = b.activity_id), 'participant_age', b.participant_age, 'guardian_relationship', b.guardian_relationship,
    'discounts', (select coalesce(jsonb_agg(jsonb_build_object('description', description, 'amount', amount)), '[]') from booking_discounts where booking_id = b.id),
    'sessions', (select coalesce(jsonb_agg(x order by x.date, x.start), '[]') from (select distinct s.date, to_char(s.start_time, 'HH24:MI') start, to_char(s.end_time, 'HH24:MI') as "end"
        from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id) x),
    'bank', case when v_status in ('pendiente_pago','comprobante_solicitado') and b.payment_method = 'transferencia' then setting('bank') end,
    'tickets', case when v_status = 'confirmada' then (select jsonb_agg(jsonb_build_object('n', person_no, 'token', token) order by person_no) from tickets where booking_id = b.id) end);
end $$;

create or replace view public.v_bookings with (security_invoker = true) as
  select b.id, b.code, b.public_token, b.user_id, b.student_id, b.organization_id, b.activity_id, b.plan_id, b.contact_name, b.contact_email, b.contact_phone,
    b.participant_name, b.participant_age, b.people,
    case when b.status = 'pendiente_pago' and b.expires_at <= now() then 'expirada' else b.status::text end as status,
    b.payment_method, b.subtotal, b.discount, b.gift_applied, b.total, b.expires_at, b.period_start, b.period_end,
    to_char(b.start_time, 'HH24:MI') as start_time, to_char(b.start_time_weekend, 'HH24:MI') as start_time_weekend,
    b.source, b.notes, b.status_reason, b.created_at, (b.created_at at time zone 'America/Santiago')::date as created_on, b.confirmed_at,
    a.name as activity, a.slug as activity_slug, coalesce(c.name, p.name, 'Arriendo de carriles') as plan, p.kind::text as plan_kind, o.name as organization,
    a.season, p.code as plan_code, b.guardian_relationship, b.gear_accepted_at
  from public.bookings b join public.activities a on a.id = b.activity_id left join public.plans p on p.id = b.plan_id
  left join public.courses c on c.id = b.course_id left join public.organizations o on o.id = b.organization_id;

create or replace view public.v_payments with (security_invoker = true) as
  select y.id, y.booking_id, y.method, y.amount, y.verified_amount, y.status, y.bank_reference, y.reason, y.reviewed_at, y.created_at,
    (y.created_at at time zone 'America/Santiago')::date as created_on, b.code, b.contact_name, b.contact_email, b.contact_phone, b.total, b.user_id, b.status::text as booking_status, a.name as activity,
    pr.id as proof_id, pr.path as proof_path, pr.mime as proof_mime, pr.created_at as proof_at, pr.duplicate_of,
    (select b2.code from public.payment_proofs d join public.bookings b2 on b2.id = d.booking_id where d.id = pr.duplicate_of) as duplicate_code, rv.full_name as reviewer, a.season
  from public.payments y join public.bookings b on b.id = y.booking_id join public.activities a on a.id = b.activity_id
  left join lateral (select * from public.payment_proofs x where x.payment_id = y.id order by x.created_at desc limit 1) pr on true
  left join public.profiles rv on rv.id = y.reviewed_by;

-- Panel de cursos de temporada: una fila por inscripción, con clases realizadas, restantes y asistencia de cada una.
create view public.v_season_enrollments with (security_invoker = true) as
  select b.*, t.ticket_id, x.*
  from public.v_bookings b
  left join lateral (select id as ticket_id from public.tickets where booking_id = b.id order by person_no limit 1) t on true
  left join lateral (
    select count(*)::int as classes_total, count(*) filter (where c.done)::int as classes_done, count(*) filter (where not c.done)::int as classes_left, count(c.checked_at)::int as attended,
      min(c.date) filter (where not c.done) as next_class, string_agg(distinct c.instructor, ', ') as instructors,
      coalesce(jsonb_agg(jsonb_build_object('session_id', c.id, 'date', c.date, 'start', c.start_time, 'end', c.end_time, 'done', c.done, 'checked_at', c.checked_at, 'instructor', c.instructor) order by c.date, c.start_time), '[]') as classes
    from (select s.id, s.date, to_char(s.start_time, 'HH24:MI') as start_time, to_char(s.end_time, 'HH24:MI') as end_time, s.ends_at <= now() as done, at.checked_at, coalesce(il.full_name, i.full_name) as instructor
      from public.booking_sessions bs join public.sessions s on s.id = bs.session_id
      left join public.session_lanes sl on sl.session_id = bs.session_id and sl.lane_id = bs.lane_id left join public.instructors il on il.id = sl.instructor_id left join public.instructors i on i.id = s.instructor_id
      left join public.attendance at on at.session_id = bs.session_id and at.ticket_id = t.ticket_id
      where bs.booking_id = b.id) c) x on true
  where b.season is not null;

-- Ingresos por curso y plan. Solo suma reservas confirmadas, es decir, con el pago aprobado por administración.
create function public.season_income(p_from date, p_to date)
returns table (season text, course text, plan text, price int, enrolled int, income bigint, pending int, pending_amount bigint)
language sql stable set search_path = public as $$
  select a.season, a.name, p.name, p.price, count(b.id) filter (where b.status = 'confirmada')::int, coalesce(sum(b.total) filter (where b.status = 'confirmada'), 0)::bigint,
    count(b.id) filter (where b.status in ('pendiente_validacion','comprobante_solicitado'))::int, coalesce(sum(b.total) filter (where b.status in ('pendiente_validacion','comprobante_solicitado')), 0)::bigint
  from activities a join plans p on p.activity_id = a.id left join v_bookings b on b.plan_id = p.id and b.period_start between p_from and p_to
  where a.season is not null and has_perm('pagos.ver') group by a.id, p.id order by a.sort, p.sort $$;

grant select on public.v_season_enrollments to authenticated;
revoke execute on function public.season_income(date, date) from public, anon;
grant execute on function public.season_income(date, date) to authenticated;
grant execute on function public.season_availability(date) to anon, authenticated;
grant execute on function public.save_season(jsonb) to authenticated;

-- ═════════ 20270101000008_nado_libre.sql ═════════
-- Reserva de nado libre: cupos para 1 y 2 horas, promoción de grupo configurable y uso de las sesiones del plan mensual.

-- ───────────── Promociones ─────────────
alter table public.promotions add column key text unique, add column max_free_people int check (max_free_people >= 1);
comment on column public.promotions.key is 'Identifica las promociones con panel propio.';
comment on column public.promotions.max_free_people is 'Entradas gratis por reserva en promociones de grupo. Vacío = una por cada grupo completo.';

-- Queda creada y DESACTIVADA: solo administración puede activarla.
insert into public.promotions (key, name, description, type, value, group_size, max_free_people, activity_ids, plan_ids, active)
select 'nado-4x5', 'Pagan 4 y la quinta persona entra gratis', 'Válida para pases de nado libre en una misma reserva.', 'grupo_gratis', 0, 5, null, array[a.id],
  (select array_agg(id order by sort) from public.plans where activity_id = a.id and code in ('NL-1H','NL-2H')), false
from public.activities a where a.slug = 'nado-libre';

create or replace function public.compute_discounts(p_plan public.plans, p_unit int, p_people int, p_coupon text, p_email text, p_org uuid, p_lock boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pr promotions; v_sub int := p_unit * p_people; v_amt int; v_uses int; v_mine int;
  best jsonb; best_amt int := 0; stack jsonb := '[]'; stack_amt int := 0; found_coupon boolean := false; item jsonb;
begin
  for pr in select * from promotions where active
      and (starts_on is null or starts_on <= today_cl()) and (ends_on is null or ends_on >= today_cl())
      and (code is null or upper(code) = upper(nullif(trim(p_coupon), '')))
      order by id
  loop
    if pr.code is not null then found_coupon := true; end if;
    if p_lock and (pr.max_uses is not null or pr.max_uses_per_customer is not null) then perform 1 from promotions where id = pr.id for update; end if;
    select count(distinct b.id), count(distinct b.id) filter (where lower(b.contact_email) = lower(p_email))
      into v_uses, v_mine from booking_discounts d join bookings b on b.id = d.booking_id
      where d.promotion_id = pr.id and is_occupying(b.status, b.expires_at);
    if (pr.activity_ids is not null and not p_plan.activity_id = any(pr.activity_ids))
      or (pr.plan_ids is not null and not p_plan.id = any(pr.plan_ids))
      or (pr.organization_id is not null and pr.organization_id is distinct from active_org(auth.uid()))
      or p_people < pr.min_people
      or (pr.max_uses is not null and v_uses >= pr.max_uses)
      or (pr.max_uses_per_customer is not null and p_email is not null and v_mine >= pr.max_uses_per_customer)
    then
      if pr.code is not null then perform fail('El cupón no aplica a esta reserva o ya alcanzó su límite de usos.'); end if;
      continue;
    end if;
    v_amt := least(v_sub, case pr.type when 'porcentaje' then round(v_sub * pr.value / 100.0)::int when 'monto_fijo' then pr.value
                    else least(p_people / pr.group_size, coalesce(pr.max_free_people, p_people)) * p_unit end);
    if v_amt <= 0 then continue; end if;
    item := jsonb_build_object('promotion_id', pr.id, 'description', pr.name, 'amount', v_amt);
    if v_amt > best_amt then best := item; best_amt := v_amt; end if;
    if pr.stackable then
      v_amt := least(v_amt, v_sub - stack_amt);
      if v_amt > 0 then stack := stack || jsonb_set(item, '{amount}', to_jsonb(v_amt)); stack_amt := stack_amt + v_amt; end if;
    end if;
  end loop;
  if nullif(trim(p_coupon), '') is not null and not found_coupon then perform fail('El cupón no existe o está vencido.'); end if;
  if stack_amt >= best_amt then return stack; end if;
  return jsonb_build_array(best);
end $$;

/** Promociones de grupo vigentes y automáticas de una actividad: solo lo que un visitante puede ver. El descuento siempre lo calcula compute_discounts. */
create or replace function public.group_promos(p_activity uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'description', p.description, 'group_size', p.group_size, 'min_people', p.min_people,
      'max_free_people', p.max_free_people, 'plan_ids', p.plan_ids, 'ends_on', p.ends_on) order by p.group_size), '[]')
  from promotions p where p.active and p.type = 'grupo_gratis' and p.code is null and p.organization_id is null
    and (p.starts_on is null or p.starts_on <= today_cl()) and (p.ends_on is null or p.ends_on >= today_cl())
    and (p.activity_ids is null or p_activity = any(p.activity_ids))
    and (p.max_uses is null or p.max_uses > (select count(distinct b.id) from booking_discounts d join bookings b on b.id = d.booking_id where d.promotion_id = p.id and is_occupying(b.status, b.expires_at))) $$;

/** Cotización. En un pase se puede pedir solo el precio (sin fecha ni hora): devuelve descuentos y total, con available = false. */
create or replace function public.quote_booking(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl plans; v_people int := coalesce((p->>'people')::int, 1); v_disc jsonb; v_sum int; v_unit int; v_list jsonb; v_gift int := 0; v_total int; v_ok boolean; v_n int := 0;
begin
  select * into pl from plans where id = (p->>'plan_id')::uuid;
  if not found then perform fail('El plan no existe.'); end if;
  if pl.convenio_only and my_active_org() is null and not has_perm('reservas.gestionar') then perform fail('El plan no existe.'); end if;
  if v_people not between 1 and coalesce(setting_int('max_people_per_booking'), 10) then perform fail('Cantidad de personas no permitida.'); end if;
  if pl.kind <> 'pase' or (p->>'date') is not null then
    select jsonb_agg(jsonb_build_object('session_id', r.session_id, 'date', r.date, 'start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'),
             'problem', r.problem, 'remaining', case when r.session_id is not null then session_remaining(r.session_id) end) order by r.date, r.start_time),
           bool_and(r.session_id is null or (r.problem is null and session_remaining(r.session_id) >= v_people)), count(r.session_id)
      into v_list, v_ok, v_n
      from resolve_sessions(pl, (p->>'course_id')::uuid, (p->>'date')::date, (p->>'time')::time, (p->>'time_weekend')::time, (p->>'age')::int) r;
  end if;
  v_unit := unit_price(pl, (p->>'course_id')::uuid);
  v_disc := compute_discounts(pl, v_unit, v_people, p->>'coupon', p->>'email', null);
  select coalesce(sum((x->>'amount')::int), 0) into v_sum from jsonb_array_elements(v_disc) x;
  v_total := v_unit * v_people - v_sum;
  if nullif(trim(p->>'gift_card'), '') is not null then
    select least(balance, v_total) into v_gift from gift_cards where code = upper(trim(p->>'gift_card')) and active and (expires_on is null or expires_on >= today_cl());
    if coalesce(v_gift, 0) = 0 and v_total > 0 then perform fail('La gift card no es válida o no tiene saldo.'); end if;
  end if;
  return jsonb_build_object('sessions', coalesce(v_list, '[]'), 'available', coalesce(v_ok, false) and v_n > 0, 'unit', v_unit,
    'subtotal', v_unit * v_people, 'discounts', v_disc, 'gift', coalesce(v_gift, 0), 'total', v_total - coalesce(v_gift, 0));
end $$;

-- ───────────── Cupos de 1 y 2 horas ─────────────
-- La grilla entregada por el centro separa cada bloque de 1 hora por 10 minutos: dos bloques seguidos forman el pase de 2 horas.
update public.settings set value = '10', description = 'Minutos de separación tolerados entre dos bloques para considerarlos continuos. La grilla actual tiene 10. Vacío = modalidad de 2 horas deshabilitada en línea.'
  where key = 'double_block_max_gap_minutes' and value is null;

/** Horarios de nado libre con sus cupos reales para 1 hora y, en la misma fila, para 2 horas (el menor cupo de ambos bloques).
    Los carriles que usan escuela, cursos, verano o arriendos ya no figuran en la sesión, así que no suman cupos. */
create or replace function public.swim_availability(p_from date, p_to date)
returns table(session_id uuid, date date, start_time time, end_time time, remaining int, state text, second_id uuid, second_start time, second_end time, remaining_2 int, state_2 text)
language sql stable security definer set search_path = public as $$
  with v as materialized (select g.* from get_availability(p_from, p_to, (select id from activities where slug = 'nado-libre')) g),
    cfg as (select setting_int('double_block_max_gap_minutes') gap, coalesce(setting_int('last_spots_threshold'), 3) few)
  select v.session_id, v.date, v.start_time, v.end_time, v.remaining, v.state, n.session_id, n.start_time, n.end_time, least(v.remaining, n.remaining),
    case when v.state in ('cerrado','sin_configurar') then v.state
         when c.gap is null then 'sin_habilitar'
         when n.session_id is null then 'sin_bloque'
         when n.state = 'sin_configurar' then n.state
         when least(v.remaining, n.remaining) = 0 then 'agotado'
         when least(v.remaining, n.remaining) <= c.few then 'ultimos'
         else 'disponible' end
  from v cross join cfg c left join lateral (
    select x.* from v x where c.gap is not null and x.date = v.date and x.state <> 'cerrado'
      and x.start_time >= v.end_time and x.start_time <= v.end_time + make_interval(mins => c.gap) order by x.start_time limit 1) n on true
  order by v.date, v.start_time $$;

-- ───────────── Sesiones del plan mensual ─────────────
insert into public.settings (key, value, label, description, is_public) values
('plan_sessions_online', 'true', 'Usar sesiones del plan en otro horario', 'Permite que un cliente con plan mensual de nado libre use una de sus sesiones pendientes en otro día u horario que su plan incluya, sin pagar de nuevo. La anticipación exigida es la de “Horas mínimas para reagendar en línea”.', true);

create table public.plan_session_moves (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  from_date date not null, from_time time not null, to_date date not null, to_time time not null,
  recovered boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now());
create index on public.plan_session_moves (booking_id);
comment on table public.plan_session_moves is 'Historial de sesiones de un plan mensual usadas en otro día u horario. recovered = la sesión original fue suspendida por el centro.';
alter table public.plan_session_moves enable row level security;
revoke all on public.plan_session_moves from anon, authenticated;
grant select on public.plan_session_moves to authenticated;
create policy lee on public.plan_session_moves for select to authenticated using (exists (select 1 from public.bookings b where b.id = booking_id));
create trigger audit_plan_session_moves after insert or update or delete on public.plan_session_moves for each row execute function public.audit();

create or replace function public.plan_sessions_online() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce((select value = 'true'::jsonb from settings where key = 'plan_sessions_online'), false) $$;

/** Planes mensuales de nado libre vigentes de quien consulta, con las sesiones que todavía puede usar en otro horario.
    Una sesión pendiente sirve mientras cumpla la anticipación para reagendar; una suspendida por el centro se puede recuperar hasta el fin del plan. */
create or replace function public.my_swim_plans() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'token', b.public_token, 'plan', pl.name, 'participant', b.participant_name, 'weekdays', pl.weekdays, 'blocks', pl.blocks_per_day,
      'starts_on', m.starts_on, 'ends_on', m.ends_on, 'hours', setting_int('reschedule_hours_before'),
      'total', (select count(distinct s.date) from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id),
      'attended', (select count(distinct s.date) from attendance a join tickets t on t.id = a.ticket_id join sessions s on s.id = a.session_id where t.booking_id = b.id),
      'sessions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.date), '[]') from (
          select s.date, to_char(min(s.start_time), 'HH24:MI') as start, to_char(max(s.end_time), 'HH24:MI') as "end", bool_or(s.status <> 'programada') as suspended,
            bool_or(s.status <> 'programada') or coalesce(min(s.starts_at) > now() + make_interval(hours => setting_int('reschedule_hours_before')), false) as usable
          from (select distinct session_id from booking_sessions where booking_id = b.id) bs join sessions s on s.id = bs.session_id
          where not exists (select 1 from attendance a join tickets t on t.id = a.ticket_id where t.booking_id = b.id and a.session_id = s.id)
          group by s.date having bool_or(s.status <> 'programada') or min(s.starts_at) > now()) x)) order by m.ends_on), '[]')
  from memberships m join bookings b on b.id = m.booking_id and b.status = 'confirmada' join plans pl on pl.id = m.plan_id and pl.kind = 'mensual'
    join activities a on a.id = pl.activity_id and a.slug = 'nado-libre'
  where auth.uid() is not null and m.user_id = auth.uid() and m.ends_on >= today_cl() and plan_sessions_online() $$;

/** Usa una sesión pendiente del plan en otro día u horario, sin cobro. Todo ocurre en una sola transacción: o se mueve completa o no cambia nada. */
create or replace function public.use_plan_session(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m memberships; b bookings; pl plans; v_from date := (p->>'from')::date; v_date date := (p->>'date')::date; v_time time := (p->>'time')::time;
  v_src uuid[]; v_new uuid[]; v_all uuid[]; v_id uuid; v_susp boolean; v_start timestamptz; v_old time; v_hours int := setting_int('reschedule_hours_before'); v_problem text; v_at timestamptz;
  v_names text[] := array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
begin
  if auth.uid() is null then perform fail('Ingresa a tu cuenta para usar tu plan.'); end if;
  if not plan_sessions_online() then perform fail('Para cambiar una sesión de tu plan escríbenos por WhatsApp.'); end if;
  if gear_required() and not coalesce((p->>'gear_accepted')::boolean, false) then perform fail('Confirma que conoces los implementos de uso obligatorio.'); end if;
  select * into m from memberships where id = (p->>'membership')::uuid and user_id = auth.uid();
  if not found then perform fail('No encontramos ese plan en tu cuenta.'); end if;
  select * into b from bookings where id = m.booking_id for update;
  select * into pl from plans where id = m.plan_id;
  if b.status <> 'confirmada' or pl.kind <> 'mensual' or not exists (select 1 from activities where id = pl.activity_id and slug = 'nado-libre') then perform fail('Ese plan no permite cambiar sesiones en línea.'); end if;
  if v_date is null or v_time is null or v_from is null then perform fail('Selecciona una fecha y un horario.'); end if;
  if v_date < m.starts_on or v_date > m.ends_on then perform fail('Tu plan está vigente del ' || to_char(m.starts_on, 'DD-MM-YYYY') || ' al ' || to_char(m.ends_on, 'DD-MM-YYYY') || '.'); end if;
  if v_date > today_cl() + coalesce(setting_int('booking_horizon_days'), 30) then perform fail('Todavía no se puede reservar con tanta anticipación.'); end if;
  if not extract(isodow from v_date)::int = any(pl.weekdays) then
    perform fail('Tu plan contempla ' || (select string_agg(v_names[d], ', ' order by d) from unnest(pl.weekdays) d) || '.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('reserva:' || lower(b.contact_email), 0));

  select array_agg(distinct s.id), bool_or(s.status <> 'programada'), min(s.starts_at), min(s.start_time) into v_src, v_susp, v_start, v_old
    from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id and s.date = v_from
      and not exists (select 1 from attendance a join tickets t on t.id = a.ticket_id where t.booking_id = b.id and a.session_id = s.id);
  if v_src is null then perform fail('Esa sesión de tu plan ya fue usada. Elige otra.'); end if;
  if not v_susp then
    if v_hours is null then perform fail('Para cambiar una sesión de tu plan escríbenos por WhatsApp.'); end if;
    if v_start <= now() + make_interval(hours => v_hours) then perform fail('Las sesiones de tu plan se cambian con al menos ' || v_hours || ' horas de anticipación.'); end if;
  end if;
  if v_date <> v_from and exists (select 1 from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id and s.date = v_date and s.status = 'programada') then
    perform fail('Ya tienes una sesión de tu plan ese día.');
  end if;

  pl.kind := 'pase'; pl.choose_one_day := false; -- busca un solo día, con la cantidad de bloques del plan
  select array_agg(x.session_id order by x.session_id) filter (where x.session_id is not null), max(x.problem) into v_new, v_problem from resolve_sessions(pl, null, v_date, v_time, null, b.participant_age) x;
  if v_problem is not null or v_new is null then perform fail(coalesce(v_problem, 'Ese horario no existe') || '.'); end if;
  if v_new <@ v_src then perform fail('Esa sesión ya está reservada con tu plan.'); end if;
  if exists (select 1 from booking_sessions bs join bookings x on x.id = bs.booking_id where bs.session_id = any(v_new) and x.id <> b.id and lower(x.contact_email) = lower(b.contact_email)
      and lower(x.participant_name) = lower(b.participant_name) and is_occupying(x.status, x.expires_at)) then perform fail('Ya tienes una reserva en ese horario.'); end if;

  select array_agg(distinct x order by x) into v_all from unnest(v_new || v_src) x;
  perform 1 from sessions where id = any(v_all) order by id for update;
  delete from booking_sessions where booking_id = b.id and session_id = any(v_src);
  foreach v_id in array v_new loop perform allocate(b.id, v_id, b.people); end loop;
  update sessions set updated_at = now() where id = any(v_all);
  insert into plan_session_moves (booking_id, from_date, from_time, to_date, to_time, recovered, created_by) values (b.id, v_from, v_old, v_date, v_time, v_susp, auth.uid());
  select min(starts_at) into v_at from sessions where id = any(v_new);
  perform notify(b.contact_email, 'reagendada', booking_payload(b.id) || jsonb_build_object('date', v_at));
  return jsonb_build_object('token', b.public_token, 'code', b.code, 'date', v_date, 'time', to_char(v_time, 'HH24:MI'));
end $$;

/** Usos vigentes de cada promoción, con el mismo criterio que aplica sus límites: no cuentan las reservas canceladas ni vencidas. */
create or replace function public.promotion_uses() returns table (promotion_id uuid, uses int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_perm('promociones.gestionar');
  return query select d.promotion_id, count(distinct b.id)::int from booking_discounts d join bookings b on b.id = d.booking_id
    where d.promotion_id is not null and is_occupying(b.status, b.expires_at) group by d.promotion_id;
end $$;

revoke execute on function public.group_promos(uuid), public.swim_availability(date, date), public.plan_sessions_online(), public.my_swim_plans(), public.use_plan_session(jsonb), public.promotion_uses() from public, anon, authenticated;
grant execute on function public.group_promos(uuid), public.swim_availability(date, date) to anon, authenticated;
grant execute on function public.my_swim_plans(), public.use_plan_session(jsonb), public.promotion_uses() to authenticated;

-- ═════════ 20270101000009_anticipacion_plan.sql ═════════
-- Anticipación propia para usar una sesión del plan mensual en otro horario: 12 horas, definidas por el centro.
-- No cambia "Horas mínimas para reagendar en línea", que rige las reservas sueltas y sigue a la espera de una definición.
insert into public.settings (key, value, label, description, is_public) values
('plan_session_hours_before', '12', 'Horas mínimas para cambiar una sesión del plan', 'Anticipación con que un cliente con plan mensual de nado libre puede usar una sesión en otro horario. Vacío = debe contactar al centro.', true);
update public.settings set description = 'Permite que un cliente con plan mensual de nado libre use una de sus sesiones pendientes en otro día u horario que su plan incluya, sin pagar de nuevo.' where key = 'plan_sessions_online';

/** Planes mensuales de nado libre vigentes de quien consulta, con las sesiones que todavía puede usar en otro horario.
    Una sesión pendiente sirve mientras cumpla la anticipación propia del plan; una suspendida por el centro se puede recuperar hasta el fin del plan. */
create or replace function public.my_swim_plans() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'token', b.public_token, 'plan', pl.name, 'participant', b.participant_name, 'weekdays', pl.weekdays, 'blocks', pl.blocks_per_day,
      'starts_on', m.starts_on, 'ends_on', m.ends_on, 'hours', setting_int('plan_session_hours_before'),
      'total', (select count(distinct s.date) from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id),
      'attended', (select count(distinct s.date) from attendance a join tickets t on t.id = a.ticket_id join sessions s on s.id = a.session_id where t.booking_id = b.id),
      'sessions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.date), '[]') from (
          select s.date, to_char(min(s.start_time), 'HH24:MI') as start, to_char(max(s.end_time), 'HH24:MI') as "end", bool_or(s.status <> 'programada') as suspended,
            bool_or(s.status <> 'programada') or coalesce(min(s.starts_at) > now() + make_interval(hours => setting_int('plan_session_hours_before')), false) as usable
          from (select distinct session_id from booking_sessions where booking_id = b.id) bs join sessions s on s.id = bs.session_id
          where not exists (select 1 from attendance a join tickets t on t.id = a.ticket_id where t.booking_id = b.id and a.session_id = s.id)
          group by s.date having bool_or(s.status <> 'programada') or min(s.starts_at) > now()) x)) order by m.ends_on), '[]')
  from memberships m join bookings b on b.id = m.booking_id and b.status = 'confirmada' join plans pl on pl.id = m.plan_id and pl.kind = 'mensual'
    join activities a on a.id = pl.activity_id and a.slug = 'nado-libre'
  where auth.uid() is not null and m.user_id = auth.uid() and m.ends_on >= today_cl() and plan_sessions_online() $$;

/** Usa una sesión pendiente del plan en otro día u horario, sin cobro. Todo ocurre en una sola transacción: o se mueve completa o no cambia nada. */
create or replace function public.use_plan_session(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m memberships; b bookings; pl plans; v_from date := (p->>'from')::date; v_date date := (p->>'date')::date; v_time time := (p->>'time')::time;
  v_src uuid[]; v_new uuid[]; v_all uuid[]; v_id uuid; v_susp boolean; v_start timestamptz; v_old time; v_hours int := setting_int('plan_session_hours_before'); v_problem text; v_at timestamptz;
  v_names text[] := array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
begin
  if auth.uid() is null then perform fail('Ingresa a tu cuenta para usar tu plan.'); end if;
  if not plan_sessions_online() then perform fail('Para cambiar una sesión de tu plan escríbenos por WhatsApp.'); end if;
  if gear_required() and not coalesce((p->>'gear_accepted')::boolean, false) then perform fail('Confirma que conoces los implementos de uso obligatorio.'); end if;
  select * into m from memberships where id = (p->>'membership')::uuid and user_id = auth.uid();
  if not found then perform fail('No encontramos ese plan en tu cuenta.'); end if;
  select * into b from bookings where id = m.booking_id for update;
  select * into pl from plans where id = m.plan_id;
  if b.status <> 'confirmada' or pl.kind <> 'mensual' or not exists (select 1 from activities where id = pl.activity_id and slug = 'nado-libre') then perform fail('Ese plan no permite cambiar sesiones en línea.'); end if;
  if v_date is null or v_time is null or v_from is null then perform fail('Selecciona una fecha y un horario.'); end if;
  if v_date < m.starts_on or v_date > m.ends_on then perform fail('Tu plan está vigente del ' || to_char(m.starts_on, 'DD-MM-YYYY') || ' al ' || to_char(m.ends_on, 'DD-MM-YYYY') || '.'); end if;
  if v_date > today_cl() + coalesce(setting_int('booking_horizon_days'), 30) then perform fail('Todavía no se puede reservar con tanta anticipación.'); end if;
  if not extract(isodow from v_date)::int = any(pl.weekdays) then
    perform fail('Tu plan contempla ' || (select string_agg(v_names[d], ', ' order by d) from unnest(pl.weekdays) d) || '.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('reserva:' || lower(b.contact_email), 0));

  select array_agg(distinct s.id), bool_or(s.status <> 'programada'), min(s.starts_at), min(s.start_time) into v_src, v_susp, v_start, v_old
    from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id and s.date = v_from
      and not exists (select 1 from attendance a join tickets t on t.id = a.ticket_id where t.booking_id = b.id and a.session_id = s.id);
  if v_src is null then perform fail('Esa sesión de tu plan ya fue usada. Elige otra.'); end if;
  if not v_susp then
    if v_hours is null then perform fail('Para cambiar una sesión de tu plan escríbenos por WhatsApp.'); end if;
    if v_start <= now() + make_interval(hours => v_hours) then perform fail('Las sesiones de tu plan se cambian con al menos ' || v_hours || ' horas de anticipación.'); end if;
  end if;
  if v_date <> v_from and exists (select 1 from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id and s.date = v_date and s.status = 'programada') then
    perform fail('Ya tienes una sesión de tu plan ese día.');
  end if;

  pl.kind := 'pase'; pl.choose_one_day := false; -- busca un solo día, con la cantidad de bloques del plan
  select array_agg(x.session_id order by x.session_id) filter (where x.session_id is not null), max(x.problem) into v_new, v_problem from resolve_sessions(pl, null, v_date, v_time, null, b.participant_age) x;
  if v_problem is not null or v_new is null then perform fail(coalesce(v_problem, 'Ese horario no existe') || '.'); end if;
  if v_new <@ v_src then perform fail('Esa sesión ya está reservada con tu plan.'); end if;
  if exists (select 1 from booking_sessions bs join bookings x on x.id = bs.booking_id where bs.session_id = any(v_new) and x.id <> b.id and lower(x.contact_email) = lower(b.contact_email)
      and lower(x.participant_name) = lower(b.participant_name) and is_occupying(x.status, x.expires_at)) then perform fail('Ya tienes una reserva en ese horario.'); end if;

  select array_agg(distinct x order by x) into v_all from unnest(v_new || v_src) x;
  perform 1 from sessions where id = any(v_all) order by id for update;
  delete from booking_sessions where booking_id = b.id and session_id = any(v_src);
  foreach v_id in array v_new loop perform allocate(b.id, v_id, b.people); end loop;
  update sessions set updated_at = now() where id = any(v_all);
  insert into plan_session_moves (booking_id, from_date, from_time, to_date, to_time, recovered, created_by) values (b.id, v_from, v_old, v_date, v_time, v_susp, auth.uid());
  select min(starts_at) into v_at from sessions where id = any(v_new);
  perform notify(b.contact_email, 'reagendada', booking_payload(b.id) || jsonb_build_object('date', v_at));
  return jsonb_build_object('token', b.public_token, 'code', b.code, 'date', v_date, 'time', to_char(v_time, 'HH24:MI'));
end $$;

-- ═════════ 20270101000010_sabados.sql ═════════
-- Sábados de 09:00 a 17:00, definido por el centro. Se agregan los bloques que faltaban (1 hora, con la misma pausa de 10 minutos).
-- Domingos y festivos siguen de 09:00 a 13:30.
do $$
declare v_act uuid; v_base uuid; v_id uuid; t time; v_to date;
begin
  select id into v_act from activities where slug = 'nado-libre';
  -- Carriles y cupos: los mismos que el centro ya tenga definidos para el último bloque del sábado. Si aún no hay, quedan sin configurar.
  select id into v_base from schedules where activity_id = v_act and active and course_id is null and 6 = any(weekdays) and start_time < '13:40' order by start_time desc limit 1;
  select max(date) into v_to from sessions;
  foreach t in array array['13:40','14:50','16:00']::time[] loop
    continue when v_act is null or exists (select 1 from schedules where activity_id = v_act and active and course_id is null and 6 = any(weekdays) and start_time < t + interval '1 hour' and end_time > t);
    insert into schedules (activity_id, weekdays, on_holidays, start_time, end_time) values (v_act, '{6}', false, t, t + interval '1 hour') returning id into v_id;
    insert into schedule_lanes (schedule_id, lane_id, capacity, instructor_id) select v_id, lane_id, capacity, instructor_id from schedule_lanes where schedule_id = v_base;
    if v_to > today_cl() then perform generate_sessions_internal(today_cl() + 1, v_to, v_id); end if; -- agenda ya publicada
  end loop;
end $$;

/** Días de un plan de horario fijo en los que la hora elegida no existe (o no tiene un segundo bloque, si el plan es de dos horas).
    Vacío si la hora no pertenece a ningún horario recurrente: en ese caso manda la agenda. */
create function public.plan_days_without_time(p_plan public.plans, p_from date, p_time time, p_time_weekend time) returns int[]
language sql stable security definer set search_path = public as $$
  with sc as (select * from schedules where activity_id = p_plan.activity_id and active and course_id is null and week_of_month is null
      and (valid_from is null or valid_from <= p_from + 31) and (valid_until is null or valid_until >= p_from)),
  d as (select w, case when p_time_weekend is not null and w >= 6 then p_time_weekend else p_time end as t from unnest(p_plan.weekdays) w),
  r as (select d.w, exists (select 1 from sc a where d.w = any(a.weekdays) and a.start_time = d.t and (p_plan.blocks_per_day < 2 or exists (select 1 from sc b
      where d.w = any(b.weekdays) and b.start_time >= a.end_time and b.start_time <= a.end_time + make_interval(mins => coalesce(setting_int('double_block_max_gap_minutes'), 0))))) as ok from d)
  select case when bool_or(ok) then coalesce(array_agg(w order by w) filter (where not ok), '{}') else '{}'::int[] end from r $$;
revoke execute on function public.plan_days_without_time(public.plans, date, time, time) from public, anon, authenticated;

create or replace function public.resolve_sessions(p_plan public.plans, p_course uuid, p_date date, p_time time, p_time_weekend time, p_age int)
returns table (session_id uuid, date date, start_time time, end_time time, problem text)
language plpgsql stable security definer set search_path = public as $$
declare d date; v_miss int[]; v_to date; v_days int[]; v_time time; s sessions; s2 sessions; v_gap int; n int := 0; v_max date;
begin
  if p_plan.kind = 'curso' then
    if p_course is null then perform fail('Selecciona un curso.'); end if;
    return query select x.id, x.date, x.start_time, x.end_time,
        case when x.starts_at <= now() then 'El curso ya comenzó' when x.status <> 'programada' then 'Sesión suspendida' end
      from sessions x where x.course_id = p_course and x.status <> 'cancelada' order by x.date;
    return;
  end if;
  if p_date is null or p_time is null then perform fail('Selecciona una fecha y un horario.'); end if;
  if p_date < today_cl() then perform fail('La fecha seleccionada ya pasó.'); end if;
  if p_plan.blocks_per_day = 2 then
    v_gap := setting_int('double_block_max_gap_minutes');
    if v_gap is null then perform fail('La modalidad de 2 horas aún no está habilitada para reserva en línea. Escríbenos por WhatsApp.'); end if;
  end if;

  v_days := case when p_plan.kind in ('pase','evento') or p_plan.choose_one_day then array[extract(isodow from p_date)::int] else p_plan.weekdays end;
  if p_plan.choose_one_day and not v_days <@ p_plan.weekdays then perform fail('Este plan no contempla ese día de la semana.'); end if;
  v_to := case p_plan.kind when 'mensual' then (p_date + interval '1 month')::date - 1 when 'paquete' then p_date + 90 else p_date end;
  select max(x.date) into v_max from sessions x where x.activity_id = p_plan.activity_id and x.course_id is null and x.rental_id is null;
  if p_plan.kind = 'mensual' and (v_max is null or v_max < v_to - 7) then
    perform fail('La agenda de esas fechas todavía no está publicada. Elige una fecha de inicio más cercana.');
  end if;

  -- Plan de horario fijo: la hora debe existir en cada día del plan. Sin esto se cobraría el mes completo con días que nunca tendrían sesión.
  if p_plan.kind = 'mensual' and not p_plan.choose_one_day then
    v_miss := plan_days_without_time(p_plan, p_date, p_time, p_time_weekend);
    if cardinality(v_miss) > 0 then
      perform fail('Ese horario' || case when p_plan.blocks_per_day = 2 then ' de dos horas' else '' end || ' no está disponible los '
        || (select string_agg((array['lunes','martes','miércoles','jueves','viernes','sábados','domingos'])[w], ', ' order by w) from unnest(v_miss) w) || '. Elige una hora que exista todos los días de tu plan.');
    end if;
  end if;

  d := p_date;
  while d <= v_to loop
    if extract(isodow from d)::int = any(v_days) then
      v_time := case when p_time_weekend is not null and (extract(isodow from d) >= 6 or is_holiday(d)) then p_time_weekend else p_time end;
      select x.* into s from sessions x where x.activity_id = p_plan.activity_id and x.date = d and x.start_time = v_time
        and x.course_id is null and x.rental_id is null and x.status <> 'cancelada'
        and (p_age is null or ((x.min_age is null or p_age >= x.min_age) and (x.max_age is null or p_age <= x.max_age)));
      if not found or s.status = 'bloqueada' then
        if p_plan.kind <> 'paquete' and d <= v_max then
          return query select null::uuid, d, v_time, null::time, case when is_holiday(d) then 'Feriado: sin sesión en ese horario' else 'Sin sesión programada' end;
        end if;
      else
        s2 := null;
        if p_plan.blocks_per_day = 2 then
          select x.* into s2 from sessions x where x.activity_id = p_plan.activity_id and x.date = d and x.course_id is null and x.rental_id is null
            and x.status = 'programada' and x.start_time >= s.end_time and x.start_time <= s.end_time + make_interval(mins => v_gap)
            order by x.start_time limit 1;
          if s2.id is null then
            return query select null::uuid, d, v_time, null::time, 'No hay un segundo bloque continuo en ese horario'::text;
            d := d + 1; continue;
          end if;
        end if;
        return query select s.id, s.date, s.start_time, s.end_time, case when s.starts_at <= now() then 'El horario ya comenzó' end;
        if s2.id is not null then return query select s2.id, s2.date, s2.start_time, s2.end_time, null::text; end if;
        n := n + 1;
        if p_plan.kind = 'paquete' and n >= p_plan.classes_count then return; end if;
      end if;
    end if;
    d := d + 1;
  end loop;
  if p_plan.kind = 'paquete' and n < p_plan.classes_count then
    perform fail('No hay suficientes clases programadas en ese horario para completar el plan (' || n || ' de ' || p_plan.classes_count || ').');
  end if;
end $$;

-- ═════════ 20270101000011_pago_presencial.sql ═════════
-- Pago presencial con débito o crédito.
-- 1) El cliente reserva un pase en el sitio y paga en recepción al llegar: el cupo queda apartado hasta poco después de su hora de entrada.
-- 2) Administración registra el pago (débito, crédito, efectivo o transferencia). Nada se confirma solo.
alter table public.bookings drop constraint bookings_payment_method_check;
alter table public.bookings add constraint bookings_payment_method_check check (payment_method in ('transferencia','presencial','debito','credito','efectivo','planilla','gift_card','cortesia','pasarela'));

insert into public.settings (key, value, label, description, is_public) values
('onsite_pay', 'true', 'Reservar en línea y pagar en el centro', 'Permite reservar un pase en el sitio y pagarlo en recepción con débito o crédito. El cupo queda apartado sin pago hasta la hora de entrada. Los planes mensuales no usan esta opción.', true),
('onsite_grace_minutes', '15', 'Minutos de espera del pago en el centro', 'Tiempo después de la hora de entrada para registrar el pago. Pasado ese plazo la reserva se libera.', true);

create function public.onsite_pay() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce((select value = 'true'::jsonb from settings where key = 'onsite_pay'), false) $$;
revoke execute on function public.onsite_pay() from public, anon, authenticated;

create or replace function public.booking_payload(p uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', b.code, 'method', b.payment_method, 'token', b.public_token, 'name', b.contact_name, 'activity', a.name, 'plan', coalesce(c.name, pl.name),
    'total', b.total, 'people', b.people, 'expires_at', b.expires_at, 'reason', b.status_reason, 'participant', b.participant_name,
    'classes', (select jsonb_agg(jsonb_build_object('date', x.date, 'start', to_char(x.start_time, 'HH24:MI')) order by x.date, x.start_time) from (select distinct s.date, s.start_time
      from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id and pl.kind in ('paquete','curso')) x),
    'date', (select min(s.starts_at) from booking_sessions bs join sessions s on s.id = bs.session_id where bs.booking_id = b.id))
  from bookings b join activities a on a.id = b.activity_id left join plans pl on pl.id = b.plan_id left join courses c on c.id = b.course_id where b.id = p $$;

create or replace function public.expire_holds() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from bookings where status = 'pendiente_pago' and expires_at <= now() for update skip locked loop
    update bookings set status = 'expirada', status_reason = case when payment_method = 'presencial' then 'No se registró el pago en el centro' else 'No se recibió comprobante dentro del plazo' end where id = r.id;
    perform release_booking(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.submit_proof(p_token uuid, p_path text, p_mime text, p_size int, p_sha256 text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings; v_pay uuid; v_dup uuid;
begin
  select * into b from bookings where public_token = p_token for update;
  if not found then perform fail('La reserva no existe.'); end if;
  if b.status = 'pendiente_pago' and b.expires_at is not null and b.expires_at <= now() then
    perform fail('El plazo para enviar el comprobante venció y los cupos fueron liberados.');
  elsif b.status not in ('pendiente_pago','comprobante_solicitado') then
    perform fail('Esta reserva no está esperando un comprobante.');
  elsif b.payment_method = 'presencial' then perform fail('Esta reserva se paga en el centro, no por transferencia.');
  end if;
  select id into v_dup from payment_proofs where sha256 = p_sha256 order by created_at limit 1;
  select id into v_pay from payments where booking_id = b.id and status = 'comprobante_solicitado' order by created_at desc limit 1;
  if v_pay is null then
    insert into payments (booking_id, method, amount) values (b.id, 'transferencia', b.total) returning id into v_pay;
  else
    update payments set status = 'en_revision', reason = null where id = v_pay;
  end if;
  insert into payment_proofs (payment_id, booking_id, path, mime, size_bytes, sha256, duplicate_of) values (v_pay, b.id, p_path, p_mime, p_size, p_sha256, v_dup);
  update bookings set status = 'pendiente_validacion', expires_at = null, status_reason = null where id = b.id;
  perform touch_sessions_of(b.id);
  perform notify(b.contact_email, 'comprobante_recibido', booking_payload(b.id));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.review_payment(p_booking uuid, p_action text, p_amount int default null, p_reference text default null,
  p_reason text default null, p_force boolean default false, p_method text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings; pay payments; v_ref text := nullif(trim(p_reference), ''); v_org_ok boolean;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then perform fail('La reserva no existe.'); end if;
  v_org_ok := b.payment_method = 'planilla' and b.organization_id is not null and manages_org(b.organization_id);
  if not v_org_ok then perform require_perm('pagos.aprobar'); end if;
  if b.status = 'pendiente_pago' and b.expires_at is not null and b.expires_at <= now() then perform fail('La reserva ya expiró; sus cupos fueron liberados.'); end if;
  if b.status not in ('pendiente_validacion','comprobante_solicitado','pendiente_pago') then perform fail('La reserva no tiene un pago por revisar.'); end if;
  select * into pay from payments where booking_id = b.id and status in ('en_revision','comprobante_solicitado') order by created_at desc limit 1;

  if p_action = 'aprobar' then
    if p_method is not null and p_method not in ('transferencia','efectivo','debito','credito') then perform fail('Medio de pago no válido.'); end if;
    if p_method is null and b.payment_method = 'presencial' then perform fail('Indica con qué medio pagó el cliente.'); end if;
    if p_amount is null or p_amount < b.total then
      perform fail('El monto verificado debe cubrir el total de la reserva ($' || replace(to_char(b.total, 'FM999,999,999'), ',', '.') || ').');
    end if;
    if coalesce(p_method, b.payment_method) = 'transferencia' and v_ref is null then perform fail('Registra la referencia bancaria.'); end if;
    if v_ref is not null and not p_force and coalesce(p_method, b.payment_method) not in ('debito','credito','efectivo')
       and exists (select 1 from payments where lower(bank_reference) = lower(v_ref) and status = 'aprobado' and booking_id <> b.id and method not in ('debito','credito','efectivo')) then
      perform fail('Esa referencia bancaria ya fue usada en otro pago aprobado. Revisa si es un comprobante duplicado.');
    end if;
    if pay.id is null then insert into payments (booking_id, method, amount) values (b.id, coalesce(p_method, b.payment_method), b.total) returning * into pay; end if;
    update payments set status = 'aprobado', method = coalesce(p_method, method), verified_amount = p_amount, bank_reference = v_ref, reason = null, reviewed_by = auth.uid(), reviewed_at = now() where id = pay.id;
    if p_method is not null then update bookings set payment_method = p_method where id = b.id; end if;
    perform confirm_booking_internal(b.id);
  elsif p_action = 'rechazar' then
    if length(coalesce(trim(p_reason), '')) < 5 then perform fail('Indica el motivo del rechazo.'); end if;
    update payments set status = 'rechazado', reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now() where id = pay.id;
    update bookings set status = 'rechazada', status_reason = p_reason, expires_at = null where id = b.id;
    perform release_booking(b.id);
    perform notify(b.contact_email, 'pago_rechazado', booking_payload(b.id));
  elsif p_action = 'solicitar' then
    if pay.id is null or pay.method = 'planilla' then perform fail('No hay un comprobante que reemplazar.'); end if;
    if length(coalesce(trim(p_reason), '')) < 5 then perform fail('Explica al cliente qué debe corregir.'); end if;
    update payments set status = 'comprobante_solicitado', reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now() where id = pay.id;
    update bookings set status = 'comprobante_solicitado', status_reason = p_reason where id = b.id; -- el cupo sigue retenido
    perform notify(b.contact_email, 'comprobante_solicitado', booking_payload(b.id));
  else perform fail('Acción no válida.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.create_booking(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pl plans; a activities; v_rel text := nullif(left(trim(p->>'relationship'), 40), ''); v_gear boolean := coalesce((p->>'gear_accepted')::boolean, false); v_staff boolean := coalesce(p->>'source', 'web') <> 'web'; v_people int := coalesce((p->>'people')::int, 1);
  v_email text := lower(trim(p->>'email')); v_name text := trim(p->>'name'); v_phone text := trim(p->>'phone');
  v_part text; v_age int := (p->>'age')::int; v_student students; v_org uuid; v_ids uuid[]; v_first date; v_last date;
  v_unit int; v_disc jsonb; v_sum int; v_total int; v_gc gift_cards; v_gift int := 0; v_method text := coalesce(p->>'payment_method', 'transferencia');
  b bookings; v_id uuid; r record; v_hold int; v_idem uuid := (p->>'idempotency_key')::uuid; v_bad record;
begin
  if v_staff then perform require_perm('reservas.gestionar'); end if;
  if length(coalesce(v_name, '')) not between 3 and 120 then perform fail('Ingresa el nombre completo.'); end if;
  if coalesce(v_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 160 then perform fail('Ingresa un correo válido.'); end if;
  if length(regexp_replace(coalesce(v_phone, ''), '\D', '', 'g')) not between 8 and 15 then perform fail('Ingresa un teléfono válido.'); end if;
  if v_people not between 1 and coalesce(setting_int('max_people_per_booking'), 10) then perform fail('Cantidad de personas no permitida.'); end if;

  -- Serializa intentos del mismo cliente: evita dobles clics y reservas duplicadas simultáneas.
  perform pg_advisory_xact_lock(hashtextextended('reserva:' || v_email, 0));
  if v_idem is not null then
    select * into b from bookings where idempotency_key = v_idem;
    if found then return jsonb_build_object('token', b.public_token, 'code', b.code, 'status', b.status, 'id', b.id); end if;
  end if;
  perform expire_holds();

  select * into pl from plans where id = (p->>'plan_id')::uuid;
  if not found then perform fail('El plan no existe.'); end if;
  select * into a from activities where id = pl.activity_id;
  if (p->>'student_id') is not null then
    select * into v_student from students where id = (p->>'student_id')::uuid;
    v_age := extract(year from age(today_cl(), v_student.birthdate))::int;
    v_people := 1; v_rel := coalesce(v_rel, v_student.relationship);
  end if;
  -- Cursos de temporada: cada inscripción corresponde a un alumno identificado, con su apoderado si es menor de edad.
  if a.season is not null then
    if v_people > 1 then perform fail('Cada alumno se inscribe por separado: haz una reserva por persona.'); end if;
    if v_student.id is null and length(coalesce(trim(p->>'participant_name'), '')) < 3 then perform fail('Ingresa el nombre del alumno.'); end if;
    if v_age is null then perform fail('Ingresa la edad del alumno.'); end if;
    if v_age < coalesce(a.min_age, 0) then perform fail('Este curso es desde los ' || a.min_age || ' años.'); end if;
    if v_age < 18 and v_rel is null then perform fail('Indica quién es el apoderado del alumno.'); end if;
    if v_age >= 18 then v_rel := null; end if;
  end if;
  -- Declaración de implementos: la exige el servidor, no solo la pantalla.
  if not v_staff and gear_required() and not v_gear then perform fail('Confirma que conoces los implementos de uso obligatorio.'); end if;
  v_org := check_eligibility(pl, v_student.id, v_staff, v_age);
  if v_org is not null and v_people > 1 then perform fail('El beneficio de convenio es personal: una persona por reserva.'); end if;
  if pl.kind = 'curso' and not v_staff and not coalesce((select enrollment_open from courses where id = (p->>'course_id')::uuid and plan_id = pl.id), false) then
    perform fail('Las inscripciones de este curso están cerradas.');
  end if;
  if not v_staff and pl.kind <> 'curso' and a.season is null and (p->>'date')::date > today_cl() + coalesce(setting_int('booking_horizon_days'), 30) then
    perform fail('Todavía no se puede reservar con tanta anticipación.');
  end if;
  v_part := coalesce(v_student.full_name, nullif(trim(p->>'participant_name'), ''), v_name);
  if not v_staff and (select count(*) from bookings where lower(contact_email) = v_email and status = 'pendiente_pago' and expires_at > now()) >= 3 then
    perform fail('Tienes 3 reservas esperando pago. Completa o cancela alguna antes de crear otra.');
  end if;

  -- Resolver, validar y BLOQUEAR todas las sesiones en orden estable (evita interbloqueos).
  select array_agg(x.session_id order by x.session_id) filter (where x.session_id is not null), min(x.date), max(x.date)
    into v_ids, v_first, v_last
    from resolve_sessions(pl, (p->>'course_id')::uuid, (p->>'date')::date, (p->>'time')::time, (p->>'time_weekend')::time, v_age) x;
  if v_ids is null then perform fail('No hay sesiones disponibles para esa selección.'); end if;
  select * into v_bad from resolve_sessions(pl, (p->>'course_id')::uuid, (p->>'date')::date, (p->>'time')::time, (p->>'time_weekend')::time, v_age) x
    where x.problem is not null and (x.session_id is not null or pl.kind in ('pase','evento')) limit 1;
  if found and not (v_staff and v_bad.session_id is not null) then perform fail(v_bad.problem || '.'); end if;
  perform 1 from sessions where id = any(v_ids) order by id for update;

  select s.date, s.start_time into r from booking_sessions bs join bookings x on x.id = bs.booking_id join sessions s on s.id = bs.session_id
    where bs.session_id = any(v_ids) and lower(x.contact_email) = v_email and lower(x.participant_name) = lower(v_part) and is_occupying(x.status, x.expires_at) limit 1;
  if found then perform fail(v_part || ' ya tiene una reserva el ' || to_char(r.date, 'DD-MM-YYYY') || ' a las ' || to_char(r.start_time, 'HH24:MI') || '.'); end if;

  v_unit := unit_price(pl, (p->>'course_id')::uuid);
  v_disc := compute_discounts(pl, v_unit, v_people, p->>'coupon', v_email, v_org, true);
  select coalesce(sum((x->>'amount')::int), 0) into v_sum from jsonb_array_elements(v_disc) x;
  v_total := v_unit * v_people - v_sum;
  if nullif(trim(p->>'gift_card'), '') is not null and v_total > 0 then
    select * into v_gc from gift_cards where code = upper(trim(p->>'gift_card')) and active and (expires_on is null or expires_on >= today_cl()) for update;
    if not found or v_gc.balance = 0 then perform fail('La gift card no es válida o no tiene saldo.'); end if;
    v_gift := least(v_gc.balance, v_total);
    v_total := v_total - v_gift;
  end if;

  if v_total = 0 then v_method := case when v_gift > 0 then 'gift_card' else 'cortesia' end;
  elsif v_method = 'planilla' then
    if v_org is null or not (select payroll_deduction from organizations where id = v_org) then perform fail('El descuento por planilla no está habilitado para tu convenio.'); end if;
  elsif v_method = 'presencial' then -- reserva ahora y paga en recepción al llegar
    if not onsite_pay() then perform fail('Por ahora las reservas en línea se pagan por transferencia.'); end if;
    if pl.kind <> 'pase' then perform fail('Los planes se pagan por transferencia o directamente en recepción.'); end if;
  elsif v_method in ('efectivo','debito','credito') and not v_staff then perform fail('Medio de pago no disponible.');
  elsif v_method not in ('transferencia','efectivo','debito','credito') then perform fail('Medio de pago no disponible.');
  end if;
  if v_method = 'transferencia' and not v_staff and coalesce(setting('bank')->>'account_number', '') = '' then
    perform fail('El pago por transferencia aún no está habilitado. ' || case when onsite_pay() and pl.kind = 'pase' then 'Elige pagar en el centro o escríbenos' else 'Escríbenos' end || ' por WhatsApp para coordinar tu reserva.');
  end if;
  v_hold := coalesce(case when v_staff then (p->>'hold_minutes')::int end, setting_int('hold_minutes'), 15);

  insert into bookings (code, user_id, student_id, organization_id, activity_id, plan_id, course_id, contact_name, contact_email, contact_phone,
      participant_name, participant_age, people, payment_method, subtotal, discount, gift_applied, gift_card_id, total, expires_at,
      period_start, period_end, start_time, start_time_weekend, source, notes, idempotency_key, created_by, guardian_relationship, gear_accepted_at)
  values (new_booking_code(), case when v_staff then (select id from profiles where lower(email) = v_email limit 1) else auth.uid() end,
      v_student.id, v_org, pl.activity_id, pl.id, (p->>'course_id')::uuid, v_name, v_email, v_phone, v_part, v_age, v_people, v_method,
      v_unit * v_people, v_sum, v_gift, case when v_gift > 0 then v_gc.id end, v_total,
      case when v_method = 'planilla' then null
        when v_method = 'presencial' then (select min(starts_at) from sessions where id = any(v_ids)) + make_interval(mins => coalesce(setting_int('onsite_grace_minutes'), 15))
        else now() + make_interval(mins => least(v_hold, 4320)) end,
      case when pl.kind = 'mensual' then (p->>'date')::date else v_first end,
      case when pl.kind = 'mensual' then ((p->>'date')::date + interval '1 month')::date - 1 else v_last end,
      (p->>'time')::time, (p->>'time_weekend')::time, coalesce(p->>'source', 'web'), left(p->>'notes', 500), v_idem, auth.uid(), v_rel, case when v_gear then now() end)
  returning * into b;
  foreach v_id in array v_ids loop perform allocate(b.id, v_id, v_people); end loop;
  insert into booking_discounts (booking_id, promotion_id, description, amount)
    select b.id, (x->>'promotion_id')::uuid, x->>'description', (x->>'amount')::int from jsonb_array_elements(v_disc) x;
  if v_gift > 0 then
    update gift_cards set balance = balance - v_gift where id = v_gc.id;
    insert into gift_card_movements (gift_card_id, booking_id, amount, reason) values (v_gc.id, b.id, -v_gift, 'Uso en reserva ' || b.code);
  end if;
  perform touch_sessions_of(b.id);

  if v_total = 0 then
    insert into payments (booking_id, method, amount, verified_amount, status, reviewed_at) values (b.id, v_method, 0, 0, 'aprobado', now());
    perform confirm_booking_internal(b.id);
  elsif v_method = 'planilla' then
    update bookings set status = 'pendiente_validacion' where id = b.id;
    insert into payments (booking_id, method, amount) values (b.id, 'planilla', v_total);
    perform notify(v_email, 'reserva_creada', booking_payload(b.id));
  else
    perform notify(v_email, 'reserva_creada', booking_payload(b.id));
    if v_staff and coalesce((p->>'confirm')::boolean, false) then
      perform review_payment(b.id, 'aprobar', v_total, p->>'reference', null, false, v_method);
    end if;
  end if;
  select * into b from bookings where id = b.id;
  return jsonb_build_object('token', b.public_token, 'code', b.code, 'status', b.status, 'id', b.id);
end $$;

-- ═════════ 20270101000012_cobro_recepcion.sql ═════════
-- Recepción registra los cobros con débito y crédito. No puede aprobar ni rechazar transferencias.
-- El permiso aparece en Configuración → Roles y permisos como «pagos.cobrar».
insert into public.role_permissions (role, permission) values ('admin', 'pagos.cobrar'), ('recepcion', 'pagos.cobrar') on conflict do nothing;

create or replace function public.review_payment(p_booking uuid, p_action text, p_amount int default null, p_reference text default null,
  p_reason text default null, p_force boolean default false, p_method text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings; pay payments; v_ref text := nullif(trim(p_reference), ''); v_org_ok boolean;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then perform fail('La reserva no existe.'); end if;
  v_org_ok := b.payment_method = 'planilla' and b.organization_id is not null and manages_org(b.organization_id);
  -- Recepción solo registra cobros con tarjeta de reservas sin pagar; transferencias, efectivo y rechazos siguen siendo de administración.
  if not v_org_ok and not (has_perm('pagos.cobrar') and p_action = 'aprobar' and b.status = 'pendiente_pago' and coalesce(p_method, '') in ('debito','credito')) then
    perform require_perm('pagos.aprobar');
  end if;
  if b.status = 'pendiente_pago' and b.expires_at is not null and b.expires_at <= now() then perform fail('La reserva ya expiró; sus cupos fueron liberados.'); end if;
  if b.status not in ('pendiente_validacion','comprobante_solicitado','pendiente_pago') then perform fail('La reserva no tiene un pago por revisar.'); end if;
  select * into pay from payments where booking_id = b.id and status in ('en_revision','comprobante_solicitado') order by created_at desc limit 1;

  if p_action = 'aprobar' then
    if p_method is not null and p_method not in ('transferencia','efectivo','debito','credito') then perform fail('Medio de pago no válido.'); end if;
    if p_method is null and b.payment_method = 'presencial' then perform fail('Indica con qué medio pagó el cliente.'); end if;
    if p_amount is null or p_amount < b.total then
      perform fail('El monto verificado debe cubrir el total de la reserva ($' || replace(to_char(b.total, 'FM999,999,999'), ',', '.') || ').');
    end if;
    if coalesce(p_method, b.payment_method) = 'transferencia' and v_ref is null then perform fail('Registra la referencia bancaria.'); end if;
    if v_ref is not null and not p_force and coalesce(p_method, b.payment_method) not in ('debito','credito','efectivo')
       and exists (select 1 from payments where lower(bank_reference) = lower(v_ref) and status = 'aprobado' and booking_id <> b.id and method not in ('debito','credito','efectivo')) then
      perform fail('Esa referencia bancaria ya fue usada en otro pago aprobado. Revisa si es un comprobante duplicado.');
    end if;
    if pay.id is null then insert into payments (booking_id, method, amount) values (b.id, coalesce(p_method, b.payment_method), b.total) returning * into pay; end if;
    update payments set status = 'aprobado', method = coalesce(p_method, method), verified_amount = p_amount, bank_reference = v_ref, reason = null, reviewed_by = auth.uid(), reviewed_at = now() where id = pay.id;
    if p_method is not null then update bookings set payment_method = p_method where id = b.id; end if;
    perform confirm_booking_internal(b.id);
  elsif p_action = 'rechazar' then
    if length(coalesce(trim(p_reason), '')) < 5 then perform fail('Indica el motivo del rechazo.'); end if;
    update payments set status = 'rechazado', reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now() where id = pay.id;
    update bookings set status = 'rechazada', status_reason = p_reason, expires_at = null where id = b.id;
    perform release_booking(b.id);
    perform notify(b.contact_email, 'pago_rechazado', booking_payload(b.id));
  elsif p_action = 'solicitar' then
    if pay.id is null or pay.method = 'planilla' then perform fail('No hay un comprobante que reemplazar.'); end if;
    if length(coalesce(trim(p_reason), '')) < 5 then perform fail('Explica al cliente qué debe corregir.'); end if;
    update payments set status = 'comprobante_solicitado', reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now() where id = pay.id;
    update bookings set status = 'comprobante_solicitado', status_reason = p_reason where id = b.id; -- el cupo sigue retenido
    perform notify(b.contact_email, 'comprobante_solicitado', booking_payload(b.id));
  else perform fail('Acción no válida.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ═════════ 20270101000013_recepcion_aprueba.sql ═════════
-- Recepción también aprueba y rechaza pagos: transferencias, efectivo y tarjetas. Decisión del centro.
-- No cambia nada más: precios, configuración y roles siguen fuera de su alcance.
-- Para dejar a recepción solo con tarjetas, quítale «pagos.aprobar» en Configuración → Roles y permisos.
insert into public.role_permissions (role, permission) values ('recepcion', 'pagos.aprobar') on conflict do nothing;

-- ═════════ 20270101000014_permisos_servidor.sql ═════════
-- El servidor (service_role) necesita permiso sobre todo lo creado después de la migración 3.
-- Algunos proyectos de Supabase lo dan por defecto y otros no: aquí queda explícito. No cambia lo que ven visitantes ni clientes.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- ═════════ 20270101000015_blindaje.sql ═════════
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

-- ═════════ 20270101000016_modo_demostracion.sql ═════════
-- Aviso visible y sitio oculto en los buscadores mientras el centro muestra un modelo. Parte apagado.
insert into public.settings (key, value, is_public, label, description) values ('demo_mode', 'false', true, 'Modo demostración',
  'Muestra en todo el sitio el aviso de que las reservas no son reales y lo oculta de Google. Apágalo antes de abrir al público.') on conflict (key) do nothing;

-- Deja registrado qué se instaló, para que las próximas actualizaciones apliquen solo lo nuevo.
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations (version, name) values
  ('20270101000001', 'esquema'),
  ('20270101000002', 'funciones'),
  ('20270101000003', 'seguridad'),
  ('20270101000004', 'catalogo'),
  ('20270101000005', 'ubicacion'),
  ('20270101000006', 'punto_exacto'),
  ('20270101000007', 'verano'),
  ('20270101000008', 'nado_libre'),
  ('20270101000009', 'anticipacion_plan'),
  ('20270101000010', 'sabados'),
  ('20270101000011', 'pago_presencial'),
  ('20270101000012', 'cobro_recepcion'),
  ('20270101000013', 'recepcion_aprueba'),
  ('20270101000014', 'permisos_servidor'),
  ('20270101000015', 'blindaje'),
  ('20270101000016', 'modo_demostracion')
on conflict (version) do nothing;
commit;
notify pgrst, 'reload schema';
