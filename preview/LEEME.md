# Vista previa en el navegador

`npm run preview:build` genera `preview/dist`: las mismas pantallas y acciones de `src/`, con las migraciones reales corriendo en un PostgreSQL dentro del navegador (PGlite).
Sirve para mostrar y probar el flujo sin servidor. No es producción: los datos son ficticios, viven en la memoria de la pestaña y se pierden al recargar.
Solo se reemplazan las piezas de infraestructura (`preview/shims`): rutas de Next, sesión, almacenamiento de archivos y conexión a Supabase.
