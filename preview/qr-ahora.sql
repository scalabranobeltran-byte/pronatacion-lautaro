-- Solo vista previa: deja una reserva confirmada con ingreso válido en este momento, para probar el control de acceso a cualquier hora.
do $$
declare b uuid; cur record; s uuid;
begin
  select bk.id, bs.session_id into b, s from bookings bk join booking_sessions bs on bs.booking_id = bk.id join sessions x on x.id = bs.session_id
    where bk.status = 'confirmada' and bk.people = 1 and x.date > today_cl() + 2 and bk.contact_email like 'persona%' order by x.date desc limit 1;
  select x.id, x.start_time, (select min(lane_id) from session_lanes where session_id = x.id) lane into cur from sessions x join activities a on a.id = x.activity_id
    where a.slug = 'nado-libre' and x.status = 'programada' and x.date = today_cl() and now() between x.starts_at - interval '25 min' and x.ends_at - interval '5 min' and session_remaining(x.id) > 0 order by x.starts_at desc limit 1;
  perform set_config('session_replication_role', 'replica', true);
  if cur.id is not null then
    update booking_sessions set session_id = cur.id, lane_id = cur.lane where booking_id = b;
    update bookings set period_start = today_cl(), period_end = today_cl(), start_time = cur.start_time where id = b;
  else
    update sessions set date = today_cl(), schedule_id = null, is_manual = true, start_time = least(localtime, '22:30'::time), end_time = least(localtime, '22:30'::time) + interval '55 min', starts_at = now() - interval '5 min', ends_at = now() + interval '55 min' where id = s;
  end if;
  update bookings set participant_name = 'Ingreso Demo', contact_name = 'Ingreso Demo' where id = b;
end $$;
