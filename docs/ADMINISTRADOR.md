# Manual del administrador

El panel está en `/admin`. Cada persona ve solo lo que su rol permite.

## Puesta en marcha

Hasta completar los pasos 1 a 3, el sitio muestra la información pero no acepta reservas.

1. **Cuenta bancaria.** Configuración → Banco y reglas → *Guardar datos bancarios*. Solo la ve quien tiene una reserva por pagar.
2. **Carriles y cupos.** Calendario → Horarios → *Carriles*, en cada horario. Marca los carriles que usa la actividad y cuántas personas caben en cada uno. Si dos actividades se cruzan en un carril, el sistema lo rechaza.
3. **Publicar la agenda.** Calendario → Agenda semanal → *Publicar*. Crea las sesiones hasta la fecha que elijas. Repetirlo no duplica nada.
4. **Reglas.** Configuración → Banco y reglas: plazos para cancelar y reagendar, texto de la política, anticipación del QR, pase de 2 horas y uso de sesiones del plan mensual.
5. **Feriados y cierres.** Calendario → Feriados y cierres.
6. **Profesores.** Agrégalos con su correo. Al crear su cuenta con ese mismo correo quedan vinculados.
7. **Equipo.** Cada persona se registra en el sitio y luego cambias su rol en Clientes. Solo el superadministrador asigna roles. **Pide que ingrese ese mismo día** y active su verificación en dos pasos: hasta que lo haga, no puede abrir el panel.
8. Revisa los puntos por definir en [CONTRADICCIONES.md](CONTRADICCIONES.md).

## Seguridad del equipo

- **Dos pasos.** Para entrar al panel se usa la contraseña y un código de 6 números de una aplicación gratuita del teléfono (Google Authenticator o Microsoft Authenticator). La primera vez, el sitio muestra un código QR para escanear.
- **Si alguien pierde su teléfono:** Clientes → su nombre → *Cambiar rol* → *Reiniciar verificación*. Solo lo hace el superadministrador. Si es el superadministrador quien lo pierde, se borra su factor en Supabase → Authentication → Users. Conviene tener **dos superadministradores**.
- **Si alguien deja de trabajar en el centro:** cambia su rol a Cliente ese mismo día. Pierde el acceso de inmediato.
- Una cuenta por persona. Con cuentas compartidas, la auditoría no sirve para saber quién hizo qué.
- Clientes muestra en la columna *Dos pasos* quién está pendiente.

## Cada día

### Cobrar una reserva que se paga en el centro
El cliente reserva un pase en el sitio y elige "En el centro, con débito o crédito". Su cupo queda apartado hasta 15 minutos después de su hora de entrada.
1. Pide el número de reserva (empieza con PN-) o el nombre.
2. Cobra en la máquina.
3. Pagos → *Por cobrar en recepción* → *Registrar pago*. Elige débito, crédito, efectivo o transferencia, y escribe el monto cobrado.
4. La reserva queda confirmada y el código QR aparece en el teléfono del cliente.

Recepción y administración pueden hacer estos pasos, y también aprobar o rechazar transferencias. El sistema guarda quién registró cada pago. Para que recepción solo cobre con tarjeta, el superadministrador le quita `pagos.aprobar` en Configuración → Roles y permisos; así conserva `pagos.cobrar`, que permite débito y crédito.

Si el pago no se registra a tiempo, la reserva expira y el cupo se libera. Si la persona llega más tarde y quedan cupos, véndele una *Reserva manual*.

En Configuración → Banco y reglas puedes cambiar los minutos de espera o desactivar *Reservar en línea y pagar en el centro*. El sitio registra el pago, pero no se conecta con la máquina de tarjetas.

### Validar una transferencia
1. Pagos → *Revisar pago*.
2. Mira el comprobante. Si el mismo archivo se usó en otra reserva, aparece un aviso.
3. **Comprueba el abono en la cartola del banco.** La imagen sola no prueba el pago.
4. Escribe el monto recibido y la referencia, y aprueba. Si el monto no cubre el total, no se confirma. Si la referencia ya se usó en otro pago aprobado, el sistema te avisa.

También puedes pedir otro comprobante o rechazar. Al rechazar, el cupo se libera. Nada se confirma solo.

### Recibir a la gente
Asistencia y QR → *Activar cámara*. Verde: puede ingresar, y la asistencia queda registrada. Rojo: aparece el motivo (otra fecha, pago pendiente, ya utilizado). Cada ingreso sirve una vez por persona y sesión. Si falla la cámara, usa el código manual o la *Lista de asistencia*.

### Reserva por WhatsApp o en el mesón
Reservas → *Reserva manual*. Usa los mismos cupos que la web, así que no hay sobreventa. Con débito, crédito, efectivo o una transferencia ya recibida queda confirmada; por transferencia pendiente, retiene el cupo por el tiempo que elijas. Aquí también se venden los planes mensuales, los de fin de semana y los de convenio con tarjeta.

### Carriles
Control de carriles muestra los seis carriles por horario. Toca uno para cambiar su capacidad o profesor, o para liberarlo. *Bloquear* cierra una sesión. *Sesión especial* crea una fuera del horario habitual. No se puede dejar la capacidad por debajo de las personas ya inscritas.

## Ubicación y contacto

En **Configuración → Ubicación y contacto** cambias la dirección, el punto del mapa, los enlaces de Google Maps y Waze, el WhatsApp, el Instagram y las indicaciones del camino. Se actualiza en todo el sitio y en los correos nuevos.

Para fijar el punto:

1. Abre Google Maps y busca la **entrada** del recinto.
2. En el celular mantén presionado ese lugar; en el computador haz clic derecho. Aparecen dos números, como latitud y longitud.
3. Cópialos y pégalos en **Pegar punto de Google Maps**.
4. Revisa el marcador en la vista previa, toca **Probar la ruta** y guarda.

Si el centro tiene ficha en Google Maps, pega también su enlace (**Compartir → Copiar vínculo**) y el código de **Compartir → Insertar un mapa**: así el mapa muestra la ficha con el nombre.

Mientras falte el punto, el sitio no muestra el mapa ni las rutas, para no enviar a nadie a un lugar equivocado.

El **horario de atención** no se escribe a mano: sale de los horarios activos del Calendario y de los feriados y cierres que registres ahí.

## Nado libre

La reserva tiene tres pasos: horario, datos, y pago. El cliente ve solo los horarios publicados y sus cupos reales, y los pagos se siguen aprobando a mano.

**Promoción "Pagan 4 y la quinta persona entra gratis"** (Promociones). Viene desactivada. Mientras lo esté, el sitio no la menciona ni descuenta.

1. Enciende *Ofrecer la promoción en las reservas*.
2. Elige las fechas de vigencia y si aplica al pase de 1 hora, al de 2 horas o a ambos.
3. Si quieres límites, indica usos totales, usos por cliente y entradas gratis por reserva. Vacío significa sin límite: diez personas pagan ocho.
4. Toca *Guardar promoción*.

La persona gratis también ocupa un cupo. Si la apagas, las reservas ya hechas conservan su descuento.

**Pase de 2 horas.** Son dos bloques seguidos de la agenda. Entre bloques hay 10 minutos, así que quien reserva a las 10:00 entra a esa hora y sale a las 12:10. En Configuración → Banco y reglas puedes cambiar los minutos tolerados entre bloques y escribir la indicación para esa pausa. Si dejas vacíos los minutos, el pase de 2 horas deja de reservarse en línea y deriva a WhatsApp.

**Clientes con plan mensual.** Al ingresar con su cuenta pueden usar una sesión pendiente en otro horario, sin pagar de nuevo. Se respetan los días y la vigencia de su plan, y una sesión por día. Deben hacerlo con al menos 12 horas de anticipación. Ese plazo se cambia en Configuración → Banco y reglas → *Horas mínimas para cambiar una sesión del plan*; si lo dejas vacío, el sitio los deriva a WhatsApp. Se desactiva con *Usar sesiones del plan en otro horario*.

Ese plazo es solo para los planes. Las reservas sueltas usan *Horas mínimas para reagendar en línea*, que sigue sin definir.

## Cursos de verano

Todo está en **Cursos de verano**, en el menú del panel.

**Para abrir la temporada** (en este orden):

1. En **Resumen**, ingresa la primera y la última clase y guarda. Mientras no haya fechas, el sitio muestra los precios y un botón de WhatsApp.
2. En **Horarios y cupos**, toca *Cupos* en cada horario y marca los carriles, los cupos por carril y el profesor. Un horario sin cupos aparece "Por confirmar" y deriva a WhatsApp.
3. Si aparece un aviso naranja, otra actividad usa ese carril a la misma hora. Elige otro carril o libéralo en Calendario → Horarios y vuelve a guardar. Nado libre ocupa carriles en varios de estos horarios.

**Durante la temporada:**

- **Alumnos**: busca, filtra y toca a un alumno para ver sus clases realizadas y restantes, el apoderado y el teléfono. Ahí también cancelas la inscripción, con un motivo. *Exportar Excel* descarga la lista filtrada.
- **Asistencia**: elige la fecha y marca a cada alumno. También se marca sola al escanear el QR.
- **Pagos pendientes**: revisa el comprobante contra la cuenta del banco antes de aprobar. Un comprobante nunca confirma por sí solo.
- **Precios**: cambia los valores. El precio por clase, el ahorro y la insignia "Mejor precio por clase" se recalculan.
- **Para cerrar la temporada**, desmarca *Temporada activa en el sitio*. Desaparece del sitio y nadie más se inscribe; los alumnos ya inscritos conservan sus clases.

Las clases van de lunes a viernes en días hábiles seguidos. Los feriados y cierres del Calendario se saltan. Cárgalos antes de abrir las inscripciones.

La edad mínima (6 años en grupal, 3 en personalizado) también rige en las reservas del mesón. Se cambia en Configuración → Actividades.

## Implementos obligatorios

En **Cursos de verano → Implementos** cambias los textos, las ilustraciones y la lista. Se actualiza en el sitio, las reservas, los correos nuevos y las preguntas frecuentes. Si desactivas todos, la sección y la casilla de la reserva desaparecen.

## Otras tareas

| Tarea | Dónde |
|---|---|
| Cambiar precios o crear planes | Configuración → Planes y precios. Rige para reservas nuevas |
| Textos y edades de las actividades | Configuración → Actividades |
| Abrir un curso intensivo | Calendario → Cursos: créalo, asigna carriles y publícalo |
| Aprobar un arriendo | Reservas → Solicitudes de arriendo: elige carriles y total, y *Aprobar arriendo* los bloquea |
| Evaluaciones de la escuela | Alumnos → Evaluaciones. Sin evaluación aprobada no se puede inscribir en la escuela |
| Mensualidades por vencer | Mensualidades |
| Cupones y gift cards | Promociones |
| Ingresos, ocupación y asistencia | Reportes, con exportación a Excel |
| Mensajes del formulario | Configuración → Mensajes |
| Correos sin enviar | Configuración → Correos |
| Quién cambió qué | Configuración → Auditoría |

## Convenios

1. Convenios → agrega la organización: vigencia y si permite descuento por planilla. Se crea un código para trabajadores.
2. Los trabajadores se registran, ingresan el código en su cuenta y quedan **pendientes**.
3. Valida a cada uno en Trabajadores. Solo entonces ve las tarifas preferenciales. Si asignas a alguien como encargado, esa persona puede validar desde su propia cuenta.
4. Con planilla, cada reserva espera en *Autorizar planilla* antes de confirmarse.
5. *Reporte mensual* se exporta a Excel para enviar a la empresa. Registra lo recibido en *Pagos institucionales*.

Si termina la vigencia, las tarifas dejan de verse.

## Roles

| Rol | Puede |
|---|---|
| Superadministrador | Todo, incluidos roles y permisos |
| Administrador | Toda la operación, menos asignar roles |
| Recepción | Reservas, pagos, clientes y asistencia. Registra cobros y aprueba o rechaza transferencias. No cambia precios ni configuración |
| Profesor | Ver sus clases y pasar asistencia |
| Encargado de convenio | Solo su organización, desde Mi cuenta |
| Cliente | Sus reservas, familia, pagos y QR |

Los permisos de cada rol se ajustan en Configuración → Roles y permisos.
