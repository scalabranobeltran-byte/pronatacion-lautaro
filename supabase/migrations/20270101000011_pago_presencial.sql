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
