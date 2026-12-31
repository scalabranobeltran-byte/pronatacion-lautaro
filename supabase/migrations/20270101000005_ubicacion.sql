-- Ubicación y contacto en un solo dato público, editable en Configuración.
-- lat y lng parten vacíos: el centro debe ingresar el punto exacto. Mientras falte, el sitio no muestra mapa ni rutas.
insert into public.settings (key, value, label, description, is_public) values
('contact', jsonb_build_object(
  'address', 'Camino Quilacura, km 8, Lautaro', 'region', 'Región de La Araucanía, Chile',
  'lat', null, 'lng', null, 'maps_url', null, 'waze_url', null, 'embed_url', null,
  'whatsapp', '56987830972', 'instagram', 'pronatacion_pioneros', 'directions', null),
 'Ubicación y contacto', 'Dirección, punto en el mapa, WhatsApp e Instagram que se muestran en todo el sitio y en los correos.', true)
on conflict (key) do nothing;
