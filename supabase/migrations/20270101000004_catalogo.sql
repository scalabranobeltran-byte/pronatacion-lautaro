-- Catálogo REAL según "Catálogo de actividades" y "Propuesta de convenio".
-- Lo que los documentos no definen (cupos por carril, datos bancarios, políticas) queda SIN configurar a propósito.

insert into public.lanes (id, name) select g, 'Carril ' || g from generate_series(1, 6) g;

insert into public.activities (slug, name, tagline, description, image, color, min_age, max_age, requires_evaluation, convenio_only, bookable, enrollment_open, sort) values
('nado-libre','Nado libre','Entrena a tu ritmo','Elige tu horario y disfruta de la piscina según tus objetivos, con pase diario o plan mensual.','/img/piscina.jpg','#0077B6',null,null,false,false,true,true,1),
('escuela-formativa','Escuela formativa','Aprende y mejora','Formación para niños, jóvenes y adultos con autonomía en el agua, junto a profesor certificado.','/img/escuela.jpg','#062B49',6,null,true,false,true,true,2),
('cursos-intensivos','Cursos intensivos','Avanza en menos tiempo','Programas de clases concentradas para aprender desde cero o reforzar tus habilidades. Se habilitan por temporada.','/img/nado-vertical.jpg','#7C3AED',6,null,false,false,true,true,3),
('hidrogimnasia','Hidrogimnasia','Ejercicio de bajo impacto','Movimiento, resistencia y bienestar en nuestra piscina temperada.','/img/hidrogimnasia.jpg','#0E9384',null,null,false,false,true,true,4),
('agua-yoga','Agua yoga','Equilibrio y relajación','Respiración y movimiento para conectar cuerpo y mente. Guiada por Dania, de Lawen Domo. Sin experiencia previa.','/img/aguayoga.jpg','#C2578A',null,null,false,false,true,true,5),
('arriendo-de-carriles','Arriendo de carriles','Un espacio para tu grupo','Carriles exclusivos para clubes, equipos, instituciones y deportistas. Máximo 8 personas por carril.','/img/carriles.jpg','#475467',null,null,false,false,false,true,6),
('cursos-convenio','Cursos grupales de convenio','Exclusivo convenios','Clases grupales de 50 minutos para trabajadores con convenio.','/img/escuela.jpg','#4F46E5',null,null,false,true,true,true,7),
('clases-personalizadas','Clases personalizadas','Exclusivo convenios','Clases individuales de 50 minutos con profesor certificado, adaptadas a tu nivel, ritmo y objetivos.','/img/escuela.jpg','#9333EA',null,null,false,true,true,true,8),
('evento-hidrogimnasia','Evento de hidrogimnasia','Gratis para convenios','Primer sábado de cada mes. Ejercicios de bajo impacto con profesor guía y chocolate caliente o café de cortesía al finalizar.','/img/hidrogimnasia.jpg','#0E9384',null,null,false,true,true,true,9);

insert into public.plans (activity_id, code, name, description, highlight, kind, price, weekdays, choose_one_day, blocks_per_day, classes_count, convenio_only, sort)
select a.id, v.code, v.name, v.descr, v.hl, v.kind::public.plan_kind, v.price, v.days::int[], v.one, v.blocks, v.classes, v.conv, v.sort
from (values
 ('nado-libre','NL-1H','Pase 1 hora','Un ingreso de nado libre.',null,'pase',5000,'{1,2,3,4,5,6,7}',false,1,null::int,false,1),
 ('nado-libre','NL-2H','Pase 2 horas','Dos horas continuas.',null,'pase',8000,'{1,2,3,4,5,6,7}',false,2,null,false,2),
 ('nado-libre','NL-2X','2 veces por semana','Martes y jueves, horario fijo.','Rutina flexible','mensual',27000,'{2,4}',false,1,null,false,3),
 ('nado-libre','NL-3X','3 veces por semana','Lunes, miércoles y viernes, horario fijo.','Entrenamiento constante','mensual',37000,'{1,3,5}',false,1,null,false,4),
 ('nado-libre','NL-PRO','Plan PRO','Lunes a domingo, 1 hora al día.','Más completo','mensual',59000,'{1,2,3,4,5,6,7}',false,1,null,false,5),
 ('nado-libre','NL-FDS1','Fin de semana · Modalidad 1','Una hora el sábado y una hora el domingo, horario fijo.',null,'mensual',30000,'{6,7}',false,1,null,false,6),
 ('nado-libre','NL-FDS2','Fin de semana · Modalidad 2','Dos horas continuas el sábado o el domingo.',null,'mensual',30000,'{6,7}',true,2,null,false,7),
 ('nado-libre','NL-FDSPRO','Fin de semana PRO','Dos horas el sábado y dos horas el domingo.','Más tiempo en el agua','mensual',55000,'{6,7}',false,2,null,false,8),
 ('escuela-formativa','EF-2X','2 veces por semana','Martes y jueves, junto a profesor certificado.',null,'mensual',25000,'{2,4}',false,1,null,false,1),
 ('escuela-formativa','EF-3X','3 veces por semana','Lunes, miércoles y viernes, junto a profesor certificado.',null,'mensual',35000,'{1,3,5}',false,1,null,false,2),
 ('cursos-intensivos','CI-5','Curso intensivo · 5 clases','Cinco clases de 50 minutos junto a profesores certificados.',null,'curso',47000,'{1,2,3,4,5}',false,1,5,false,1),
 ('hidrogimnasia','HG-1','Clase individual','Según disponibilidad.',null,'pase',5000,'{1,2,3,4,5}',false,1,null,false,1),
 ('hidrogimnasia','HG-8','8 clases','Martes y jueves.',null,'paquete',25000,'{2,4}',false,1,8,false,2),
 ('hidrogimnasia','HG-12','12 clases','Lunes, miércoles y viernes.',null,'paquete',35000,'{1,3,5}',false,1,12,false,3),
 ('agua-yoga','AY-1','Clase individual','Reserva previa.',null,'pase',7000,'{6}',false,1,null,false,1),
 ('agua-yoga','AY-4','Plan mensual · 4 clases','Todos los sábados.',null,'paquete',25000,'{6}',false,1,4,false,2),
 ('nado-libre','CV-2X','Convenio · 2 veces por semana','Martes y jueves, horario fijo.','Tarifa convenio','mensual',25000,'{2,4}',false,1,null,true,20),
 ('nado-libre','CV-3X','Convenio · 3 veces por semana','Lunes, miércoles y viernes, horario fijo.','Tarifa convenio','mensual',35000,'{1,3,5}',false,1,null,true,21),
 ('nado-libre','CV-FULL','Convenio · Plan FULL','Lunes a domingo, 1 hora diaria.','Tarifa convenio','mensual',56000,'{1,2,3,4,5,6,7}',false,1,null,true,22),
 ('cursos-convenio','CV-G1','1 clase grupal','50 minutos.',null,'pase',10000,'{1,2,3,4,5}',false,1,null,true,1),
 ('cursos-convenio','CV-G5','5 clases grupales','Lunes a viernes.',null,'paquete',40000,'{1,2,3,4,5}',false,1,5,true,2),
 ('cursos-convenio','CV-G10','10 clases grupales','Lunes a viernes.',null,'paquete',70000,'{1,2,3,4,5}',false,1,10,true,3),
 ('clases-personalizadas','CV-P1','1 clase personalizada','50 minutos.',null,'pase',20000,'{1,2,3,4,5}',false,1,null,true,1),
 ('clases-personalizadas','CV-P5','5 clases personalizadas','50 minutos cada clase.',null,'paquete',90000,'{1,2,3,4,5}',false,1,5,true,2),
 ('evento-hidrogimnasia','CV-EV','Entrada al evento','Primer sábado del mes, sujeto a disponibilidad.','Gratis','evento',0,'{6}',false,1,null,true,1)
) v(slug, code, name, descr, hl, kind, price, days, one, blocks, classes, conv, sort) join public.activities a on a.slug = v.slug;

insert into public.rental_rates (min_lanes, max_lanes, weekly_frequency, price_per_lane) values (1,1,1,35000),(1,1,2,30000),(2,null,1,28000),(2,null,2,25000);

-- Horarios del catálogo
insert into public.schedules (activity_id, label, weekdays, on_holidays, start_time, end_time)
select a.id, null::text, '{1,2,3,4,5}'::int[], false, t::time, t::time + interval '1 hour' from public.activities a,
  unnest(array['06:30','07:40','08:50','10:00','11:10','12:20','13:30','14:40','15:50','17:00','18:10','19:20']) t where a.slug = 'nado-libre'
union all
select a.id, null, '{6,7}'::int[], true, t::time, t::time + interval '1 hour' from public.activities a, unnest(array['09:00','10:10','11:20','12:30']) t where a.slug = 'nado-libre'
union all select id, null::text, '{1,2,3,4,5}'::int[], false, '11:00'::time, '12:00'::time from public.activities where slug = 'hidrogimnasia'
union all select id, null, '{6}'::int[], false, '11:20'::time, '12:20'::time from public.activities where slug = 'agua-yoga';

-- Escuela formativa. OJO: los documentos se contradicen para las 19:00 (ver docs/CONTRADICCIONES.md).
-- 19:00 queda abierto desde los 6 años (cubre ambas versiones) hasta que el centro lo defina en Calendario > Horarios.
insert into public.schedules (activity_id, label, weekdays, start_time, end_time, min_age, max_age)
select a.id, v.* from public.activities a, (values
  ('Infantil (6 a 14 años)', '{1,2,3,4,5}'::int[], '18:00'::time, '18:50'::time, 6, 14),
  ('19:00 – edad por confirmar', '{1,2,3,4,5}', '19:00', '19:50', 6, null),
  ('Jóvenes y adultos (15+)', '{1,2,3,4,5}', '13:00', '13:50', 15, null)) v where a.slug = 'escuela-formativa';

-- Parámetros. value null = sin definir por el centro.
insert into public.settings (key, value, label, description, is_public) values
('bank', null, 'Datos bancarios', 'Titular, RUT, banco, tipo y número de cuenta, correo. Mientras estén vacíos no se aceptan reservas con transferencia.', false),
('hold_minutes', '15', 'Minutos de retención del cupo', 'Tiempo para adjuntar el comprobante.', true),
('last_spots_threshold', '3', 'Umbral de últimos cupos', 'Desde cuántos cupos restantes se muestra en naranja.', true),
('max_people_per_booking', '10', 'Máximo de personas por reserva', null, true),
('booking_horizon_days', '30', 'Días de anticipación para reservar', null, true),
('rental_max_per_lane', '8', 'Máximo de personas por carril arrendado', 'Según catálogo.', true),
('double_block_max_gap_minutes', null, 'Intervalo máximo entre bloques (pase de 2 horas)', 'Minutos de separación tolerados entre dos bloques para considerarlos continuos. Vacío = modalidad de 2 horas deshabilitada en línea.', true),
('double_block_note', null, 'Indicación para el intervalo entre bloques', 'Qué hace el nadador entre un bloque y otro. Se muestra al reservar.', true),
('cancel_hours_before', null, 'Horas mínimas para cancelar en línea', 'Vacío = el cliente debe contactar al centro.', true),
('reschedule_hours_before', null, 'Horas mínimas para reagendar en línea', 'Vacío = el cliente debe contactar al centro.', true),
('cancellation_policy', null, 'Texto de la política de cancelación', 'Se muestra antes de pagar.', true),
('checkin_minutes_before', null, 'Minutos de anticipación para ingresar con QR', 'Vacío = se acepta durante todo el día hasta el término de la sesión.', false),
('reminder_hours_before', '24', 'Horas de anticipación del recordatorio', null, false),
('renewal_notice_days', '5', 'Días de aviso antes del vencimiento', null, false),
('rental_rate_note', null, 'Aclaración de tarifas de arriendo', 'El catálogo no precisa si el valor es por sesión o por mes.', true);
