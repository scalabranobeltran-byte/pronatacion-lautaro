# Subir la página a internet

No necesitas escribir comandos. Son tres servicios con cuenta propia, y conviene abrirlos todos con el mismo correo del centro:

| Servicio | Para qué sirve | Costo al partir |
|---|---|---|
| **GitHub** | Guarda el código, en un repositorio privado | Gratis |
| **Supabase** | Base de datos: reservas, clientes, pagos y comprobantes | Gratis para probar |
| **Netlify** | Muestra la página | Gratis para probar |

## 1. Base de datos (Supabase)

1. En supabase.com crea un proyecto. Región: **East US (Ohio)**, porque las páginas de Netlify se ejecutan ahí por defecto y así responden más rápido. Guarda la contraseña que te pide.
2. Abre **SQL Editor**, pega todo el contenido de `supabase/instalacion.sql` y presiona **Run**. Crea todo, sin datos de demostración. Si algo falla, no queda nada a medias, y si ya estaba instalado, no cambia nada.
3. En **Settings → API Keys** copia la clave *publishable* y la *secret*. En la portada del proyecto copia la dirección (`https://….supabase.co`).

La clave *secret* da acceso a todo. No la mandes por WhatsApp ni la pegues en un chat: va solo en Netlify, en el paso 2.

## 2. Página (Netlify)

1. En netlify.com: **Add new project → Import an existing project → GitHub** y elige el repositorio.
2. No cambies la configuración que aparece. En **Environment variables** agrega estas cinco **antes** de desplegar:

| Nombre | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | La dirección de tu proyecto de Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | La clave *publishable* |
| `SUPABASE_SECRET_KEY` | La clave *secret* (márcala como secreta) |
| `NEXT_PUBLIC_SITE_URL` | `https://EL-NOMBRE.netlify.app`, sin `/` al final |
| `CRON_SECRET` | Un texto largo inventado, de 40 letras y números (márcalo como secreto) |

3. Presiona **Deploy**. Si falta una clave, la publicación se detiene y el registro dice cuál (por ejemplo, *Falta SUPABASE_SECRET_KEY*). Si todo está bien, en unos minutos la página queda en `https://EL-NOMBRE.netlify.app`. El nombre se cambia en la configuración del proyecto; si lo cambias, corrige `NEXT_PUBLIC_SITE_URL` y despliega otra vez.
4. En Supabase → **Authentication → URL Configuration** escribe esa dirección en *Site URL* y agrega `https://EL-NOMBRE.netlify.app/**` en *Redirect URLs*.

## 3. Tu cuenta de superadministrador

1. Regístrate en la página **con el mismo correo de tu cuenta de Supabase**. Mientras no exista un dominio, Supabase solo envía correos a los miembros del proyecto.
2. Confirma el correo.
3. En Supabase → **SQL Editor** ejecuta esto, con tu correo:

```sql
update public.profiles set role = 'superadmin' where email = 'TU-CORREO';
```

4. Entra a `/admin`. La primera vez te pide activar la **verificación en dos pasos** con una aplicación gratuita del teléfono: hazlo de inmediato. Luego sigue la *Puesta en marcha* de [ADMINISTRADOR.md](ADMINISTRADOR.md). Hasta que definas la cuenta bancaria, los cupos y la agenda, el sitio se ve pero no acepta reservas.

### Mostrarlo primero como modelo

Para presentar el sitio antes de abrir: ejecuta en orden la primera parte de `supabase/demo/modelo.sql`, `supabase/demo/demo.sql` y el cierre de `modelo.sql`. Carga personas, reservas y pagos ficticios, y enciende el **Modo demostración**: un aviso en todo el sitio, que además queda fuera de Google. Las personas de ejemplo no tienen contraseña, así que nadie entra con ellas.

Para abrir al público, la base debe partir limpia: borra los ejemplos y apaga *Modo demostración* en Configuración.

## 4. Dominio (después)

Puedes probar todo sin dominio. **Para abrir al público sí lo necesitas**: sin él, los clientes no reciben ningún correo, ni siquiera el que confirma su cuenta.

1. Compra el nombre en **nic.cl** (los `.cl`).
2. En Netlify → **Domain management → Add a domain** escribe el dominio. Netlify te muestra qué datos poner en NIC Chile. El certificado `https` sale solo. El cambio puede demorar hasta un día.
3. Cambia `NEXT_PUBLIC_SITE_URL` en Netlify por `https://tu-dominio.cl` y despliega otra vez.
4. Repite el punto 4 del paso 2 con el dominio nuevo.

## 5. Correos (cuando tengas el dominio)

1. Crea una cuenta en resend.com, agrega tu dominio y copia en el DNS los datos que te muestra.
2. En Netlify agrega `RESEND_API_KEY` (secreta) y `EMAIL_FROM`, por ejemplo `Pronatación <reservas@tu-dominio.cl>`, y despliega otra vez.
3. En Supabase → **Authentication → Emails → SMTP Settings** activa el servidor propio: servidor `smtp.resend.com`, puerto `465`, usuario `resend`, contraseña la misma clave de Resend.
4. Para que los recordatorios salgan aunque nadie esté usando el sitio, ejecuta en el **SQL Editor**, con tu dominio y tu `CRON_SECRET`:

```sql
create extension if not exists pg_net;
select vault.create_secret('EL_MISMO_VALOR_DE_CRON_SECRET', 'cron_secret');
select cron.schedule('enviar-correos', '*/2 * * * *', $$
  select net.http_get(
    url := 'https://TU-DOMINIO/api/cron',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))
  )
$$);
```

Sin este paso el sitio no envía correos ni finge haberlo hecho: quedan pendientes en Configuración → Correos.

## 6. Seguridad

El sitio ya trae sus defensas. Estas dependen de ti, porque son tus cuentas:

1. **Activa la verificación en dos pasos en GitHub, Supabase, Netlify, Resend, NIC Chile y tu correo.** Es lo más importante de la lista: quien entra a una de esas cuentas entra a todo, sin tocar la página.
2. En Supabase → **Authentication → Email**: contraseña mínima de 10 caracteres y confirmación de correo encendida. Con el plan pagado, enciende también *Leaked password protection*.
3. En Supabase → **Authentication → Multi-Factor**: *App Authenticator (TOTP)* debe estar habilitado.
4. La clave *secret* y `CRON_SECRET` van solo en Netlify. Si alguna vez se filtra una, créala de nuevo en Supabase, cámbiala en Netlify y despliega.
5. Pon el repositorio de GitHub en **privado**. El código no contiene claves, pero sí los precios de convenio.
6. En GitHub → **Settings → Advanced Security** enciende *Dependabot alerts*: avisa cuando aparece una falla en alguna pieza que usa el sitio.

## 7. Antes de abrir al público

- **Sube Supabase al plan pagado.** El gratuito se pausa tras una semana sin uso y no tiene respaldos. Vas a guardar reservas y pagos reales.
- **Vigila los créditos de Netlify.** El plan gratuito trae 300 al mes: cada despliegue gasta 15 y cada GB transferido, 20. Con el video de portada, una primera visita pesa cerca de 5 MB en celular y 10 MB en computador, así que alcanza para unas 2.000 visitas nuevas al mes (estimación). Si se acaban, la página queda fuera de línea hasta el mes siguiente o hasta que subas de plan.
- Haz una reserva completa de prueba con un correo que no sea el tuyo, y anúlala.
- Los precios de estos servicios cambian: confírmalos en supabase.com/pricing, netlify.com/pricing, resend.com/pricing y nic.cl.

## Si prefieres Vercel

El proyecto también funciona en vercel.com con las mismas variables, y `vercel.json` ya elige São Paulo; en ese caso crea la base de Supabase también en **São Paulo**. Su plan gratuito es solo para uso personal, no comercial, así que un centro que cobra necesita el plan Pro.

## Actualizaciones

Cada cambio que se sube al repositorio se despliega solo. Si trae archivos nuevos en `supabase/migrations`, ejecuta **solo los nuevos** en el SQL Editor, en orden, antes de desplegar.
