# Arquitectura y seguridad

## Estructura

```
src/app/(sitio)      Páginas públicas, reserva y Mi cuenta
src/app/(acceso)     Ingreso, registro y contraseñas
src/app/admin        Panel administrativo
src/app/actions      Acciones de servidor: validan con Zod y llaman a la base
src/app/api/cron     Tarea programada, protegida con CRON_SECRET
src/components       ui (base), site, booking, account, admin
src/lib              Esquemas, tipos, sesión, correos y medios de pago
supabase/migrations  01 esquema · 02 funciones · 03 seguridad · 04 catálogo oficial · 05 y 06 ubicación · 07 verano · 08 y 09 nado libre, 10 sábados, 11 pago en el centro, 12 y 13 cobro y aprobación en recepción, 14 permisos del servidor, 15 blindaje, 16 modo demostración
supabase/demo        Datos ficticios, solo para localhost
tests · e2e          Base de datos · navegador
preview              Demostración que corre en el navegador
```

## Reglas en la base

Las reglas viven en PostgreSQL, no en la pantalla. Crear, cancelar o confirmar pasa por funciones que validan y bloquean; ningún cliente escribe directo en esas tablas.

- **Sin sobreventa.** Reservar bloquea las filas de los carriles y recuenta antes de asignar. Un plan mensual aparta todas sus sesiones o ninguna.
- **Sin cruces.** Una restricción de exclusión impide dos actividades en un carril a la misma hora.
- **Precios.** Se calculan en la base. El navegador nunca envía el monto.
- **Promociones.** El descuento lo calcula `compute_discounts` al reservar, con la promoción bloqueada, para que un límite de usos no se exceda con reservas simultáneas.
- **Pagos.** Adjuntar un archivo solo cambia el estado a *pendiente de validación*. Confirmar exige una persona con permiso y un monto verificado que cubra el total.

## Seguridad

- RLS en las tablas, más permisos por rol verificados dentro de cada función sensible.
- Tarifas de convenio: la política exige una membresía validada y vigente. No llegan al navegador de otras personas.
- Comprobantes en un depósito privado, hasta 4 MB. El tipo se decide por el contenido del archivo y se abren con enlaces que vencen a los 5 minutos.
- El QR contiene un identificador aleatorio, sin nombre, RUT ni correo.
- **Dos pasos para el equipo.** Sin el código del teléfono (`aal2` en la sesión), `has_perm()` y `my_role()` tratan la cuenta como la de un cliente. Lo decide la base, no la pantalla. Ajuste `staff_mfa`: parte encendido, solo lo cambia el superadministrador, y quien ya lo activó lo necesita siempre.
- **Puerta única.** Reservar, probar códigos y enviar formularios solo se puede desde el servidor del sitio (`web_call`, con la clave secreta). La clave pública del navegador no sirve para saltarse los topes.
- **Límite de intentos** por red (`src/lib/limit.ts`, `rate_hit`): contraseñas, códigos, reservas, cuentas nuevas, formularios y comprobantes. Cada intento se cuenta antes de probar, así los simultáneos no se escapan. Se guarda una huella, nunca la dirección.
- **Topes de reservas sin pagar:** 3 por correo, 3 por cuenta y 5 por teléfono. Los cambios administrativos quedan en la auditoría.
- `SUPABASE_SECRET_KEY` se usa solo en el servidor: puerta única, límites, comprobantes ya validados, correos y reinicio del segundo paso.
- `tests/blindaje.test.ts` repite los ataques. Fija además la lista de funciones que puede ejecutar un visitante: una función nueva nace abierta a cualquiera, y esa prueba falla hasta que se revoque.

## Límites conocidos

- Un ataque desde muchas redes distintas a la vez podría retener cupos sin pagar. Freno inmediato: apagar *Reservar en línea y pagar en el centro*, con lo que los cupos se liberan a los 15 minutos. Freno definitivo: un CAPTCHA, que necesita una cuenta en el servicio que se elija.
- Quien roba la contraseña de una persona del equipo que **todavía no activa** el segundo paso podría activarlo con su propio teléfono. Por eso cada cuenta se activa el mismo día en que se le da el rol. Clientes muestra quién está pendiente.
- El límite de contraseñas del sitio no cubre a quien le habla directo a Supabase con la clave pública: ahí rige el de Supabase, [150 intentos cada 5 minutos por red](https://supabase.com/docs/guides/auth/rate-limits) por defecto. Al equipo lo protege el segundo paso; a los clientes, la contraseña de 10 caracteres. Para cerrarlo del todo se activa el CAPTCHA de Supabase.
- La política de contenido permite los scripts en línea que genera Next.js. No hay ningún lugar donde el sitio inserte HTML escrito por usuarios.

## Puntos de extensión

- **Pasarela de pago:** contrato en `src/lib/payments/provider.ts`. Falta elegir proveedor, implementar el cobro y crear el webhook que verifique su firma.
- **WhatsApp Business:** los avisos ya pasan por una cola con canal. Falta agregar el canal `whatsapp` en `src/lib/notifications/dispatch.ts` con credenciales y plantillas aprobadas por Meta. Hoy solo hay botones que abren WhatsApp.
