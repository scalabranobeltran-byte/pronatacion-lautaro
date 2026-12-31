# Pronatación – Pioneros Lautaro

Plataforma de reservas del centro de natación: sitio público, reserva con cupos por carril, pago por transferencia con revisión humana, convenios, cuenta de cliente, panel administrativo e ingreso con QR.

Next.js (App Router) y TypeScript, Tailwind, Supabase (PostgreSQL, Auth, Storage, Realtime), React Hook Form con Zod y Recharts.

| Documento | Para quién |
|---|---|
| [docs/PUBLICAR.md](docs/PUBLICAR.md) | Quien sube la página a internet: hosting, dominio y correos |
| [docs/ADMINISTRADOR.md](docs/ADMINISTRADOR.md) | Quien opera el centro: configuración inicial y tareas diarias |
| [docs/CONTRADICCIONES.md](docs/CONTRADICCIONES.md) | Quien decide: diferencias entre los documentos y datos que faltan |
| [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) | Quien desarrolla: estructura, seguridad y puntos de extensión |

## Probar en tu computador

Necesitas Node 20.9 o superior y Docker en marcha.

```bash
npm install
```

```bash
npx supabase start
```

Al terminar, ese comando muestra la URL y las claves locales. Copia `.env.example` como `.env.local` y completa `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` y `CRON_SECRET` (cualquier texto largo).

```bash
npm run db:demo
```

```bash
npm run dev
```

Abre http://localhost:3000. Los correos de confirmación locales se ven en http://localhost:54324.

`db:demo` carga datos ficticios y **se niega a funcionar fuera de localhost**. Crea estas cuentas, todas con contraseña `Demo-2027!`: `superadmin@demo.test`, `admin@demo.test`, `recepcion@demo.test`, `profesor@demo.test`, `cliente@demo.test`, `convenio@demo.test` y `trabajador@demo.test`. Cupón `DEMO10`, gift card `GIFT-DEMO-2027`, código de convenio `EMPRESADEMO`.

Para volver a empezar: `npm run db:reset` y otra vez `npm run db:demo`.

## Publicar

La guía paso a paso, sin comandos, está en [docs/PUBLICAR.md](docs/PUBLICAR.md): Supabase, Netlify, primer superadministrador, dominio y correos.

Si prefieres la terminal para la base de datos, en lugar de pegar `supabase/instalacion.sql`:

```bash
npx supabase login
```

```bash
npx supabase link --project-ref TU_REFERENCIA
```

```bash
npx supabase db push
```

- `supabase/instalacion.sql` se genera con `npm run db:bundle` a partir de `supabase/migrations`. Vuelve a generarlo cada vez que agregues una migración; una prueba avisa si quedó atrasado.
- La migración deja programado en la base, si `pg_cron` está disponible: liberar cupos vencidos (cada minuto), extender la agenda (cada noche) y preparar recordatorios (cada 15 minutos). Un cupo vencido se libera igual aunque la tarea no corra, porque cada consulta de disponibilidad descuenta las retenciones vencidas.
- En **Authentication → Email** de Supabase mantén activa la confirmación de correo y exige al menos 10 caracteres de contraseña. La confirmación es parte de la seguridad: una reserva hecha como invitado solo se vincula a una cuenta con el correo verificado.
- `npm run admin:create` nombra al primer superadministrador desde la terminal, con `.env.local` apuntando al proyecto real.

## Pruebas

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run build && npm run test:e2e
```

- `npm test`: 105 pruebas contra PostgreSQL real. Reservas simultáneas por el último cupo, retención y vencimiento, reserva en línea con pago en el centro, planes mensuales, permisos por rol, privacidad de precios de convenio, reuso de QR, packs de verano (días hábiles, cupo en todas las clases, 20 inscripciones simultáneas por 2 cupos), implementos, cupos de nado libre para 1 y 2 horas, promoción de grupo y uso de sesiones del plan mensual, instalador al día con las migraciones, y ataques: robot de reservas, códigos adivinados, contraseña robada y acceso directo con la clave pública.
- `npm run test:e2e`: 90 recorridos en navegador, en computador y celular. Necesitan la base local con los datos de demostración. En un computador nuevo ejecuta antes `npx playwright install chromium`.

Las pruebas que cambian la configuración global (temporada, precios, implementos, promoción, permisos de recepción) están en `e2e/temporada.spec.ts`, `e2e/promocion.spec.ts` y `e2e/seguridad.spec.ts`: corren solas, después de las demás.

## Reserva de nado libre

- `/reservar?actividad=nado-libre` abre `src/components/booking/swim/flow.tsx`: horario, datos y pago en una sola pantalla. Los planes mensuales y las demás actividades siguen en el asistente general (`wizard.tsx`).
- `swim_availability(desde, hasta)` entrega los cupos de cada bloque para 1 y 2 horas. En 2 horas usa el menor cupo de los dos bloques seguidos. Se actualiza en tiempo real y cada 30 segundos.
- El total se calcula al instante en pantalla y `quote_booking` lo reemplaza por el del servidor. `create_booking` vuelve a calcular precio, descuento y cupos dentro de una transacción.
- La promoción de grupo es la fila `nado-4x5` de `promotions`. La migración la crea **desactivada**; se enciende en el panel. Solo en los datos de demostración viene encendida.
- `use_plan_session` cambia una sesión pendiente de un plan mensual por otra, sin cobro y en una sola transacción. Exige la anticipación de `plan_session_hours_before` (12 horas). Cada cambio queda en `plan_session_moves`.
- `/reserva/<token>/calendario.ics` entrega el evento para el calendario. La hora de Chile se convierte a UTC con el horario de verano de esa fecha.

## Cursos de verano e implementos

- Son dos actividades con `season = 'verano'` (`verano-grupal`, `verano-personalizado`). Usan los mismos planes, horarios, carriles, pagos y QR que el resto, así que comparten las reglas contra la sobreventa. La temporada (activa, nombre, primera y última clase) está en `settings.season` y se edita en el panel, sección **Cursos de verano**.
- `create_booking` bloquea y comprueba todas las clases del pack en una sola transacción: si falta cupo en una, no se reserva ninguna. `season_availability` calcula el primer inicio con cupo completo por plan y horario.
- Sin fechas o sin cupos, el sitio muestra los precios y deriva a WhatsApp. Con la temporada desactivada, la sección, el menú y las reservas de verano desaparecen; los inscritos se conservan.
- Precio por clase, ahorro e insignia se calculan desde los planes (`src/lib/season.ts`). Si cambias un precio, se recalculan.
- Los implementos están en `settings.gear`, con ilustraciones propias en `src/components/site/gear-art.tsx`. La declaración la exige la base de datos y queda con fecha en la reserva.

## Vista previa sin servidor

`npm run preview:build` genera `preview/dist`, una demostración que corre completa en el navegador con datos ficticios. No forma parte de producción. Más detalle en [preview/LEEME.md](preview/LEEME.md).

## Video de la portada

- `public/videos/pronatacion.mp4` (computador, 1276×612) y `public/videos/pronatacion-movil.mp4` (celular vertical, 404×612, encuadre que sigue a la nadadora). Sin audio, H.264, con el final fundido al inicio para que la repetición no salte.
- Lo muestra `src/components/site/hero-video.tsx`. La fotografía `public/img/piscina.jpg` se ve primero y queda si el video no carga, si la persona pidió menos movimiento o si ahorra datos.
- Para cambiarlo, reemplaza ambos archivos con el mismo nombre. Los navegadores guardan una copia por hasta un día.

## Mapa y "Cómo llegar"

La dirección, el punto, los enlaces, el WhatsApp y el Instagram son un solo dato (`settings.contact`) que se edita en Configuración → Ubicación y contacto. Lo leen el sitio, las reservas confirmadas y los correos a través de `src/lib/contact.ts`. El punto y el mapa con la ficha del centro ya vienen cargados.

El mapa es un `<iframe>` de Google sin librerías. Usa, en este orden:

1. el código de "Insertar un mapa" guardado en el panel (recomendado: gratuito, sin clave y muestra la ficha del centro);
2. la API de inserción de Google Maps, si defines `NEXT_PUBLIC_GOOGLE_MAPS_KEY` (gratuita, pero exige una cuenta de Google Cloud con facturación; restringe la clave a tu dominio);
3. el mapa simple centrado en las coordenadas. No necesita clave, pero Google no lo documenta oficialmente y podría retirarlo.

La política de seguridad (`next.config.ts`) solo permite insertar páginas de `www.google.com`.
