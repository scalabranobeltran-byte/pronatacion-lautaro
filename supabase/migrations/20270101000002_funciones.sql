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
