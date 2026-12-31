-- Aviso visible y sitio oculto en los buscadores mientras el centro muestra un modelo. Parte apagado.
insert into public.settings (key, value, is_public, label, description) values ('demo_mode', 'false', true, 'Modo demostración',
  'Muestra en todo el sitio el aviso de que las reservas no son reales y lo oculta de Google. Apágalo antes de abrir al público.') on conflict (key) do nothing;
