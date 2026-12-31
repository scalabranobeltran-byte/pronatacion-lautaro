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
supabase/migrations  01 esquema · 02 funciones · 03 seguridad · 04 catálogo oficial · 05 y 06 ubicación · 07 verano · 08 y 09 nado libre, 10 sábados, 11 pago en el centro, 12 y 13 cobro y aprobación en recepción, 14 permisos del servidor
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
- Límites por correo: 3 reservas sin pagar a la vez, 3 mensajes por hora y 3 solicitudes de arriendo pendientes. Los cambios administrativos quedan en la auditoría.
- `SUPABASE_SECRET_KEY` se usa solo en el servidor, para guardar comprobantes ya validados y enviar correos.

## Límite conocido

Los topes anteriores son por correo. Quien automatice reservas con muchos correos distintos podría retener cupos de a 15 minutos. Antes de una campaña grande conviene activar el límite por IP del firewall de Vercel y un CAPTCHA en el formulario.

## Puntos de extensión

- **Pasarela de pago:** contrato en `src/lib/payments/provider.ts`. Falta elegir proveedor, implementar el cobro y crear el webhook que verifique su firma.
- **WhatsApp Business:** los avisos ya pasan por una cola con canal. Falta agregar el canal `whatsapp` en `src/lib/notifications/dispatch.ts` con credenciales y plantillas aprobadas por Meta. Hoy solo hay botones que abren WhatsApp.
