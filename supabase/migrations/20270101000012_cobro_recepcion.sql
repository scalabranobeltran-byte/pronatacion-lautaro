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
