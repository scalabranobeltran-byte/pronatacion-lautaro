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
