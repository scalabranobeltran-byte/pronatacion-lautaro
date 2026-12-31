-- DATOS DE DEMOSTRACIÓN — nunca ejecutar en producción (scripts/seed-demo.mjs lo impide por defecto).
-- Los cupos, profesores, personas y datos bancarios de este archivo son FICTICIOS.
-- Requiere que existan los usuarios *@demo.test (los crea el script).

update public.profiles p set role = v.r::public.app_role, full_name = v.n, phone = v.t from (values
 ('superadmin@demo.test','superadmin','Superadmin Demo','+56 9 0000 0001'),('admin@demo.test','admin','Administración Demo','+56 9 0000 0002'),
 ('recepcion@demo.test','recepcion','Recepción Demo','+56 9 0000 0003'),('profesor@demo.test','profesor','Profesora Demo','+56 9 0000 0004'),
 ('cliente@demo.test','cliente','Camila Demo','+56 9 0000 0005'),('convenio@demo.test','encargado_convenio','Encargado Demo','+56 9 0000 0006'),
 ('trabajador@demo.test','cliente','Tomás Demo','+56 9 0000 0007')) v(e, r, n, t) where p.email = v.e;

update public.settings set value = v.val::jsonb from (values
 ('bank','{"holder":"CUENTA DEMO – NO TRANSFERIR","rut":"00.000.000-0","bank":"Banco de prueba","account_type":"Cuenta de prueba","account_number":"000000000","email":"demo@demo.test"}'),
 ('double_block_max_gap_minutes','10'),('double_block_note','"Ejemplo demo: el intervalo de 10 minutos entre bloques no se descuenta de tu tiempo."'),
 ('cancel_hours_before','24'),('reschedule_hours_before','12'),('checkin_minutes_before','30'),
 ('staff_mfa','false'), -- la demostración se recorre sin teléfono; en producción parte exigida
 ('cancellation_policy','"Política de ejemplo (demo): puedes cancelar hasta 24 horas antes y reagendar hasta 12 horas antes."')) v(k, val) where key = v.k;

insert into public.instructors (full_name, email, bio, profile_id) values
 ('Profesora Demo','profesor@demo.test','Escuela formativa', (select id from public.profiles where email = 'profesor@demo.test')),
 ('Profesor Demo B', null, 'Hidrogimnasia', null), ('Instructora Demo C', null, 'Agua yoga', null);

-- Sesiones de convenio (horarios ficticios: los documentos no los indican)
insert into public.schedules (activity_id, label, weekdays, start_time, end_time, week_of_month)
select id, 'Demo', '{1,2,3,4,5}'::int[], '17:00'::time, '17:50'::time, null::int from public.activities where slug in ('cursos-convenio','clases-personalizadas')
union all select id, 'Primer sábado (hora demo)', '{6}', '10:10', '11:10', 1 from public.activities where slug = 'evento-hidrogimnasia';

update public.schedules s set instructor_id = (select id from public.instructors where full_name = v.i) from (values
 ('escuela-formativa','Profesora Demo'),('verano-grupal','Profesora Demo'),('verano-personalizado','Profesor Demo B'),('cursos-convenio','Profesora Demo'),('hidrogimnasia','Profesor Demo B'),('evento-hidrogimnasia','Profesor Demo B'),('agua-yoga','Instructora Demo C')) v(slug, i)
 join public.activities a on a.slug = v.slug where s.activity_id = a.id;

-- Distribución de carriles (cupos ficticios)
insert into public.schedule_lanes (schedule_id, lane_id, capacity)
select s.id, l, case a.slug when 'nado-libre' then 4 when 'clases-personalizadas' then 1 when 'verano-personalizado' then 1 when 'escuela-formativa' then 6 else 8 end
from public.schedules s join public.activities a on a.id = s.activity_id cross join generate_series(1, 6) l
where case a.slug when 'nado-libre' then l >= case s.start_time when '17:00' then 5 when '18:10' then 4 else 3 end or s.start_time in ('06:30','07:40','08:50') when 'cursos-convenio' then l = 1 when 'clases-personalizadas' then l = 2
  when 'verano-grupal' then l = case when s.start_time >= '17:00' then 3 else 1 end when 'verano-personalizado' then l = case s.start_time when '17:00' then 4 when '18:00' then 0 else 2 end else l <= 2 end;

insert into public.special_dates (date, kind, reason) values ('2026-12-25','feriado','Navidad'), ('2027-01-01','feriado','Año Nuevo') on conflict do nothing;
-- Temporada de verano con fechas FICTICIAS. El curso personalizado de las 18:00 queda sin cupos a propósito, para mostrar la consulta por WhatsApp.
update public.settings set value = value || jsonb_build_object('starts_on', public.today_cl() - 14, 'ends_on', public.today_cl() + 70) where key = 'season';
select public.generate_sessions_internal(public.today_cl() - 30, public.today_cl() + 120);

-- Curso intensivo de ejemplo
with c as (insert into public.courses (activity_id, plan_id, name, description, level, start_date, end_date, weekdays, start_time, end_time, min_age, price, promo_price, promo_until, instructor_id, enrollment_open)
  select a.id, p.id, 'Intensivo para principiantes (demo)', 'Cinco clases de lunes a viernes para partir desde cero.', 'Principiantes',
    date_trunc('week', public.today_cl() + 7)::date, date_trunc('week', public.today_cl() + 7)::date + 4, '{1,2,3,4,5}', '10:00', '10:50', 6, 47000, 42000, public.today_cl() + 20,
    (select id from public.instructors where full_name = 'Profesora Demo'), true
  from public.activities a join public.plans p on p.activity_id = a.id where a.slug = 'cursos-intensivos' returning *),
 s as (insert into public.schedules (activity_id, course_id, label, weekdays, start_time, end_time, min_age, instructor_id, valid_from, valid_until)
  select activity_id, id, name, weekdays, start_time, end_time, min_age, instructor_id, start_date, end_date from c returning id)
insert into public.schedule_lanes (schedule_id, lane_id, capacity) select s.id, l, 6 from s, generate_series(1, 2) l;
select public.generate_sessions_internal(public.today_cl(), public.today_cl() + 30, (select id from public.schedules where course_id is not null limit 1));

insert into public.promotions (name, description, code, type, value, group_size, stackable) values
 ('Cupón demo 10%','10% de descuento','DEMO10','porcentaje',10,null,false);
-- En producción esta promoción viene desactivada; aquí se activa para poder mostrarla.
update public.promotions set active = true where key = 'nado-4x5';
insert into public.gift_cards (code, initial_amount, balance, buyer_name, recipient_name) values ('GIFT-DEMO-2027', 20000, 20000, 'Demo', 'Demo');

insert into public.organizations (name, rut, join_code, starts_on, payroll_deduction, contact_name) values ('Empresa Demo SpA','00.000.000-0','EMPRESADEMO', public.today_cl() - 60, true, 'Encargado Demo');
insert into public.org_members (organization_id, user_id, full_name, email, is_manager, status)
 select o.id, p.id, p.full_name, p.email, p.role = 'encargado_convenio', 'validado' from public.organizations o, public.profiles p where p.email in ('convenio@demo.test','trabajador@demo.test');
insert into public.org_members (organization_id, full_name, email, rut) select id, 'Trabajadora Pendiente Demo', 'pendiente@demo.test', '00.000.000-0' from public.organizations;

insert into public.students (guardian_id, full_name, birthdate, relationship) select id, 'Martina Demo', public.today_cl() - 3300, 'hija' from public.profiles where email = 'cliente@demo.test';
insert into public.students (guardian_id, full_name, birthdate, relationship) select id, 'Benjamín Demo', public.today_cl() - 4400, 'hijo' from public.profiles where email = 'cliente@demo.test';
insert into public.evaluations (student_id, status, can_float, can_move, is_autonomous, result_notes) select id, 'aprobada', true, true, true, 'Evaluación demo' from public.students where full_name = 'Martina Demo';
insert into public.evaluations (student_id, status, preferred_date) select id, 'solicitada', public.today_cl() + 3 from public.students where full_name = 'Benjamín Demo';
insert into public.rental_requests (contact_name, contact_email, contact_phone, organization_name, group_type, lanes_count, people, weekly_frequency, weekdays, start_time, start_date, message)
 values ('Entrenador Demo','club@demo.test','+56 9 0000 0009','Club Demo','Club', 2, 14, 2, '{2,4}', '20:30', public.today_cl() + 5, 'Solicitud de ejemplo');

-- Historial ficticio determinista para poblar paneles
do $$
declare s record; b uuid; n int := 0; pl public.plans; v_people int; v_past boolean; nm text;
  names text[] := array['Valentina','Matías','Sofía','Joaquín','Antonia','Vicente','Isidora','Lucas','Florencia','Diego','Emilia','Gabriel','Josefa','Renato','Amanda'];
begin
  for s in select se.*, a.slug from public.sessions se join public.activities a on a.id = se.activity_id
    where se.course_id is null and se.status = 'programada' and a.slug in ('nado-libre','hidrogimnasia','agua-yoga') and se.date between public.today_cl() - 28 and public.today_cl() + 9
      and (abs(hashtext(se.date::text || se.start_time::text || a.slug)) % 10) < (case when a.slug <> 'nado-libre' then 7 when se.start_time in ('07:40','18:10','19:20','11:20') then 8 else 3 end)
    order by se.date, se.start_time
  loop
    n := n + 1; v_past := s.ends_at < now();
    v_people := case when s.date = public.today_cl() + 2 and s.start_time = '18:10' then 10 when s.date > public.today_cl() and s.start_time = '19:20' and s.slug = 'nado-libre' then 16 else 1 + n % 4 end;
    v_people := least(v_people, public.session_remaining(s.id));
    if v_people < 1 then continue; end if;
    select * into pl from public.plans where activity_id = s.activity_id and kind = 'pase' and blocks_per_day = 1;
    nm := names[1 + n % 15] || ' Demo ' || n;
    insert into public.bookings (code, activity_id, plan_id, contact_name, contact_email, contact_phone, participant_name, people, status, subtotal, total, period_start, period_end, start_time, source, created_at, confirmed_at)
      values (public.new_booking_code(), s.activity_id, pl.id, nm, 'persona' || (n % 40) || '@demo.test', '+56 9 0000 0000', nm, v_people, 'confirmada', pl.price * v_people, pl.price * v_people, s.date, s.date, s.start_time,
        (array['web','web','whatsapp','presencial'])[1 + n % 4], least(s.starts_at - interval '1 day', now() - make_interval(hours => n % 20)), now()) returning id into b;
    perform public.allocate(b, s.id, v_people);
    insert into public.tickets (booking_id, person_no) select b, g from generate_series(1, v_people) g;
    insert into public.payments (booking_id, method, amount, verified_amount, status, bank_reference, reviewed_at)
      values (b, 'transferencia', pl.price * v_people, pl.price * v_people, 'aprobado', 'DEMO-' || n, least(s.starts_at - interval '20 hours', now() - make_interval(hours => n % 9)));
    if v_past then insert into public.attendance (ticket_id, session_id, method, checked_at) select id, s.id, 'manual', s.starts_at from public.tickets where booking_id = b and person_no <= greatest(1, v_people - n % 2); end if;
  end loop;
end $$;

-- Mensualidad vigente de la clienta demo y dos pagos por revisar (uno con comprobante repetido)
do $$
declare v_b uuid; v_u uuid; r record; pl public.plans; s public.sessions; i int; v_pay uuid; v_first uuid;
begin
  select id into v_u from public.profiles where email = 'cliente@demo.test';
  select * into pl from public.plans where code = 'NL-3X';
  insert into public.bookings (code, user_id, activity_id, plan_id, contact_name, contact_email, contact_phone, participant_name, people, status, subtotal, total, period_start, period_end, start_time)
    values (public.new_booking_code(), v_u, pl.activity_id, pl.id, 'Camila Demo', 'cliente@demo.test', '+56 9 0000 0005', 'Camila Demo', 1, 'pendiente_validacion', 37000, 37000,
      public.today_cl() - 14, (public.today_cl() - 14 + interval '1 month')::date - 1, '08:50') returning id into v_b;
  for r in select id, starts_at from public.sessions where activity_id = pl.activity_id and start_time = '08:50' and extract(isodow from date) in (1,3,5) and status = 'programada'
      and date between public.today_cl() - 14 and (public.today_cl() - 14 + interval '1 month')::date - 1 loop perform public.allocate(v_b, r.id, 1); end loop;
  insert into public.payments (booking_id, method, amount, verified_amount, status, bank_reference, reviewed_at) values (v_b, 'transferencia', 37000, 37000, 'aprobado', 'DEMO-M1', now() - interval '14 days');
  perform public.confirm_booking_internal(v_b);
  insert into public.attendance (ticket_id, session_id, method, checked_at) select t.id, x.id, 'qr', x.starts_at from public.tickets t join public.booking_sessions bs on bs.booking_id = t.booking_id
    join public.sessions x on x.id = bs.session_id where t.booking_id = v_b and x.ends_at < now() - interval '2 days';

  select * into pl from public.plans where code = 'NL-1H';
  for i in 1..2 loop
    select * into s from public.sessions where activity_id = pl.activity_id and date > public.today_cl() + i and start_time in ('10:00','10:10') and status = 'programada' order by date limit 1;
    insert into public.bookings (code, activity_id, plan_id, contact_name, contact_email, contact_phone, participant_name, people, status, subtotal, total, period_start, period_end, start_time)
      values (public.new_booking_code(), pl.activity_id, pl.id, 'Pago Pendiente Demo ' || i, 'pago' || i || '@demo.test', '+56 9 0000 0008', 'Pago Pendiente Demo ' || i, i, 'pendiente_validacion', 5000 * i, 5000 * i, s.date, s.date, s.start_time) returning id into v_b;
    perform public.allocate(v_b, s.id, i);
    insert into public.payments (booking_id, method, amount) values (v_b, 'transferencia', 5000 * i) returning id into v_pay;
    insert into public.payment_proofs (payment_id, booking_id, path, mime, size_bytes, sha256, duplicate_of) values (v_pay, v_b, 'demo/comprobante-demo.jpg', 'image/jpeg', 1000, 'demo-hash', v_first) returning id into v_first;
  end loop;
end $$;
-- Dos reservas hechas en el sitio que se pagan al llegar: el cupo está apartado y sin confirmar
do $$
declare pl public.plans; s public.sessions; i int; v_b uuid;
begin
  select * into pl from public.plans where code = 'NL-1H';
  for i in 1..2 loop
    select * into s from public.sessions where activity_id = pl.activity_id and date > public.today_cl() + i and start_time >= '11:20' and status = 'programada' and public.session_remaining(id) >= i order by starts_at limit 1;
    insert into public.bookings (code, activity_id, plan_id, contact_name, contact_email, contact_phone, participant_name, people, payment_method, expires_at, subtotal, total, period_start, period_end, start_time)
      values (public.new_booking_code(), pl.activity_id, pl.id, 'Paga En Centro Demo ' || i, 'centro' || i || '@demo.test', '+56 9 0000 0009', 'Paga En Centro Demo ' || i, i, 'presencial', s.starts_at + interval '15 minutes', 5000 * i, 5000 * i, s.date, s.date, s.start_time) returning id into v_b;
    perform public.allocate(v_b, s.id, i);
  end loop;
end $$;
-- Inscripciones ficticias a los cursos de verano: vigentes, con pago por revisar y con asistencia registrada
do $$
declare v record; pl public.plans; s record; v_b uuid; v_ids uuid[]; v_a date; v_z date; n int := 0; v_pay uuid;
begin
  for v in select * from (values
    ('Emilia Demo V', 7, 'Paula Demo V', 'madre', 'VG-10', '16:00', -6, 'confirmada'), ('Agustín Demo V', 8, 'Rodrigo Demo V', 'padre', 'VG-10', '16:00', -6, 'confirmada'),
    ('Trinidad Demo V', 6, 'Carla Demo V', 'madre', 'VG-5', '16:00', -2, 'confirmada'), ('Simón Demo V', 11, 'Jorge Demo V', 'padre', 'VG-5', '12:00', 1, 'confirmada'),
    ('Rafaela Demo V', 9, 'Inés Demo V', 'tutora legal', 'VG-10', '17:00', -3, 'confirmada'), ('Máximo Demo V', 10, 'Laura Demo V', 'madre', 'VG-10', '17:00', 0, 'confirmada'),
    ('Julieta Demo V', 7, 'Pedro Demo V', 'padre', 'VG-10', '17:00', 0, 'confirmada'), ('Tomás Demo V', 12, 'Ana Demo V', 'madre', 'VG-10', '17:00', 0, 'confirmada'),
    ('Colomba Demo V', 8, 'Marta Demo V', 'madre', 'VG-10', '17:00', 0, 'confirmada'), ('Beltrán Demo V', 9, 'Luis Demo V', 'padre', 'VG-10', '17:00', 0, 'pendiente_validacion'),
    ('Andrea Demo V', 34, null, null, 'VG-5', '18:00', 1, 'confirmada'), ('Amparo Demo V', 6, 'Rosa Demo V', 'abuela', 'VG-1', '14:00', 2, 'pendiente_validacion'),
    ('León Demo V', 3, 'Diana Demo V', 'madre', 'VP-5', '16:00', -4, 'confirmada'), ('Olivia Demo V', 4, 'Felipe Demo V', 'padre', 'VP-5', '16:00', 4, 'confirmada'),
    ('Héctor Demo V', 52, null, null, 'VP-1', '12:00', 3, 'pendiente_validacion')) x(alumno, edad, apoderado, rel, plan, hora, desde, estado)
  loop
    n := n + 1; select * into pl from public.plans where code = v.plan;
    select array_agg(q.id order by q.date), min(q.date), max(q.date) into v_ids, v_a, v_z from (select id, date from public.sessions where activity_id = pl.activity_id and start_time = v.hora::time
      and status = 'programada' and date >= public.today_cl() + v.desde and public.session_remaining(id) > 0 order by date limit pl.classes_count) q;
    insert into public.bookings (code, activity_id, plan_id, contact_name, contact_email, contact_phone, participant_name, participant_age, guardian_relationship, gear_accepted_at, people, status, subtotal, total, period_start, period_end, start_time, created_at)
      values (public.new_booking_code(), pl.activity_id, pl.id, coalesce(v.apoderado, v.alumno), 'verano' || n || '@demo.test', '+56 9 0000 00' || (10 + n), v.alumno, v.edad, v.rel, now(), 1, 'pendiente_validacion', pl.price, pl.price, v_a, v_z, v.hora::time, now() - make_interval(hours => 20 - n)) returning id into v_b;
    for s in select unnest(v_ids) id loop perform public.allocate(v_b, s.id, 1); end loop;
    if v.estado = 'confirmada' then
      insert into public.payments (booking_id, method, amount, verified_amount, status, bank_reference, reviewed_at) values (v_b, 'transferencia', pl.price, pl.price, 'aprobado', 'DEMO-V' || n, now() - make_interval(hours => 18 - n));
      perform public.confirm_booking_internal(v_b);
      insert into public.attendance (ticket_id, session_id, method, checked_at) select t.id, x.id, 'manual', x.starts_at from public.tickets t cross join public.sessions x
        where t.booking_id = v_b and x.id = any(v_ids) and x.ends_at < now() and not (n = 2 and x.date = v_a + 1);
    else
      insert into public.payments (booking_id, method, amount) values (v_b, 'transferencia', pl.price) returning id into v_pay;
      insert into public.payment_proofs (payment_id, booking_id, path, mime, size_bytes, sha256) values (v_pay, v_b, 'demo/comprobante-demo.jpg', 'image/jpeg', 1000, 'demo-verano-' || n);
    end if;
  end loop;
end $$;
update public.notifications set status = 'enviada', sent_at = now(); -- no enviar correos ficticios
