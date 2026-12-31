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
