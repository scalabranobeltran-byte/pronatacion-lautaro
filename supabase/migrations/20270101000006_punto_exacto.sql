-- Punto exacto entregado por el centro: ficha "Pronatación Pioneros Lautaro" en Google Maps (https://maps.app.goo.gl/L7eKMuRD2TFVKtLu7).
-- Solo se aplica si nadie ha ingresado otro punto desde Configuración.
update public.settings set updated_at = now(), value = value || jsonb_build_object(
  'lat', -38.5917763, 'lng', -72.3910364, 'maps_url', 'https://maps.app.goo.gl/L7eKMuRD2TFVKtLu7',
  'embed_url', 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d25000!2d-72.3910364!3d-38.5917763!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x966b35000e3678d7%3A0x408b27d171335a2f!2sPronataci%C3%B3n%20Pioneros%20Lautaro!5e0!3m2!1ses-419!2scl')
where key = 'contact' and value->>'lat' is null and value->>'lng' is null;
