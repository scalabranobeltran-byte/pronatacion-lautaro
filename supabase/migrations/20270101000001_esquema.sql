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
