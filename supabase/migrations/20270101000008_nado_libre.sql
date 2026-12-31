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
