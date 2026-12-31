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
