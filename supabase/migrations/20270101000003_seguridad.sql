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
