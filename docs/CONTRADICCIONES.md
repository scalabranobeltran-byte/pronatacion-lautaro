# Diferencias entre los documentos y datos por definir

Fuentes: catálogo PDF, documento de convenios PDF y el texto del encargo. Donde no coinciden, nada se inventó: el valor quedó editable en el panel y aquí se indica qué se cargó.

## Contradicciones

| # | Tema | Qué dice cada fuente | Qué se cargó | Dónde se cambia |
|---|---|---|---|---|
| 1 | Escuela formativa de 19:00 a 19:50 | Catálogo: jóvenes y adultos (15+), junto con las 13:00. Encargo: infantil | "19:00 – edad por confirmar", desde 6 años y sin edad máxima | Calendario → Horarios |
| 2 | Nombre del centro | Encargo: "Pioneros Lautaro". Logo y convenios: "Pioneros **de** Lautaro" | Los textos usan el del encargo. El logo no se modificó | `src/lib/site.ts` |
| 10 | Dirección | Catálogo y convenios: "Camino Quilacura, a 8 km de Lautaro". Encargo de ubicación: "Camino Quilacura, km 8, Lautaro" | La del encargo, por ser la más reciente | Configuración → Ubicación y contacto |
| 3 | Plan de $59.000 | Catálogo: "Plan PRO". Convenios: "Plan FULL" | Los dos nombres, cada uno en su lista | Configuración → Planes y precios |
| 11 | Curso de 5 clases | Catálogo: intensivo $47.000. Encargo de verano: grupal $35.000 | Los dos, sin cambiar ninguno. Durante la temporada se ven ambos en el sitio | Configuración → Planes y precios / Cursos de verano → Precios |
| 12 | Convenio frente a verano público | Convenios: grupal 5 clases $40.000 y 10 clases $70.000; personalizado $20.000 y $90.000. Verano público: $35.000 y $60.000; $20.000 y $90.000 | Los dos. En verano, el trabajador con convenio **paga más en grupal que el público** y lo mismo en personalizado | Los mismos lugares |
| 13 | Implementos obligatorios | Catálogo: seis (traje de baño, gorro, lentes, sandalias, toalla e hidratación). Encargo de verano: tres | Los tres del encargo como obligatorios. Los demás, como "Trae también" | Cursos de verano → Implementos |

## Puntos ambiguos

| # | Tema | Problema | Cómo quedó |
|---|---|---|---|
| 4 | Pase de 2 horas | Entre bloques de nado libre hay 10 minutos de pausa, así que no son continuos | Se vende como dos bloques seguidos con hasta 10 minutos entre ellos, y el cliente ve ambos horarios. Falta la indicación del centro para esa pausa (Configuración → Banco y reglas) |
| 5 | Actividades que se cruzan | Hidrogimnasia (11:00–12:00) se cruza con nado libre (11:10–12:10). La escuela también cruza bloques, y agua yoga coincide con nado libre el sábado | Conviven solo si usan carriles distintos. La base impide dos actividades a la vez en un mismo carril |
| 6 | Tarifas de arriendo ($35.000 / $30.000 un carril; $28.000 / $25.000 desde dos) | No dicen si son por sesión o por mes | Se muestran sin calcular un total. La administración escribe el total al aprobar |
| 7 | Evento gratuito mensual de hidrogimnasia para convenios | Sin horario ni cupos | Se crea en el convenio cuando estén definidos |
| 8 | Cursos y clases personalizadas de convenio | Sin horarios | Los precios se ven tras validar; se coordinan con el centro |
| 9 | Matrícula 2026 a costo $0 | No hay valor para 2027 | No se cobra matrícula |

## Lo que el centro debe definir

1. **Cupos por carril y qué carriles usa cada actividad.** El único límite escrito es de 8 personas por carril arrendado. Sin esto no se puede reservar.
2. **Cuenta bancaria.** Ningún documento la incluye. Sin ella no se aceptan transferencias.
3. **Política de cancelación y reagendamiento.** Mientras esté vacía, el cliente ve que debe contactar al centro.
4. Anticipación con que se acepta el ingreso por QR. Vacío: todo el día hasta el término de la sesión.
5. Los puntos 1, 4, 6, 7, 8 y 9 de las tablas anteriores.
6. **Verano 2027:** primera y última clase, carriles y cupos por horario, y profesores. Sin esto el sitio muestra los precios y deriva a WhatsApp.
7. **Qué carriles deja libres nado libre** a las 12:00, 14:00, 16:00, 17:00 y 18:00. El verano usa esas horas y dos actividades no pueden compartir carril.
8. **Reagendar en línea una reserva suelta.** Sin las horas mínimas de anticipación, el cliente debe escribir por WhatsApp. El plazo de los planes mensuales ya está definido.
9. **Promoción "Pagan 4 y la quinta persona entra gratis".** Está creada y desactivada. Faltan sus fechas, a qué duración aplica y sus límites.

## Ya definido

- **Punto en el mapa.** El centro entregó su ficha de Google Maps (https://maps.app.goo.gl/L7eKMuRD2TFVKtLu7): -38.5917763, -72.3910364. El nombre, el teléfono y el camino de la ficha coinciden con los documentos. Se cambia en Configuración → Ubicación y contacto.
- **Cambiar una sesión del plan mensual:** hasta 12 horas antes. Se cambia en Configuración → Banco y reglas.
- **Sábados de 09:00 a 17:00.** El catálogo original indicaba 09:00 a 13:30. Se agregaron los bloques de nado libre 13:40, 14:50 y 16:00, con los carriles y cupos del último bloque del sábado. Domingos y festivos no cambian; un sábado festivo usa el horario de festivos.
- **Planes con sábado y domingo: misma hora ambos días.** Rige para Fin de semana, PRO y FULL de convenio. Por eso solo ofrecen horas que existen los dos días (09:00, 10:10, 11:20 y 12:30), y la base rechaza las demás. La Modalidad 2, que es un solo día, sí puede usar la tarde del sábado.
- **Los planes de fin de semana siguen a la venta.** La mayoría va a nado libre esos días, pero también se venden planes mensuales y de convenio.
- **Pago en el centro con débito o crédito.** Se puede reservar en el sitio y pagar al llegar. El pago lo registra recepción o administración, y recién ahí aparece el código QR.
- **Recepción también aprueba transferencias.** Siempre a mano y revisando el abono en la cuenta. No cambia precios ni configuración.

## Supuestos míos, por confirmar

- **El horario de atención es el de las actividades.** Ningún documento indica un horario de atención propio. Se calcula desde los horarios activos (hoy lunes a viernes de 06:30 a 20:20, sábado de 09:00 a 17:00, domingo y festivos de 09:00 a 13:30), más los feriados y cierres del Calendario.
- **Reglas del pago en el centro.** El cupo se guarda hasta 15 minutos después de la hora de entrada (se cambia en Configuración → Banco y reglas). Vale para pases de un día; los planes y packs se reservan en línea por transferencia o se contratan en recepción. Un mismo correo puede tener hasta 3 reservas sin pagar.
- La sección de ubicación pedida para "cursos de verano" está en la página Cursos de verano y también en Cursos intensivos.
- Un pack de verano se toma siempre a la misma hora y en días hábiles seguidos desde la fecha elegida. Si el alumno tiene menos de 18 años, los datos del apoderado son obligatorios.
- **Usar una sesión del plan mensual es cambiarla de horario.** Los planes tienen horario fijo y todas sus sesiones ya tienen cupo. Reservar "con el plan" libera una sesión pendiente y toma otra, sin sumar visitas. Una sesión a la que no se asistió cuenta como usada. Si el centro la suspendió, se puede recuperar.
- La promoción de 5 personas da una entrada gratis por cada grupo completo: con 10 personas, dos. Se limita desde el panel.
- En los horarios, "Mañana" es antes de las 12:00, "Mediodía" de 12:00 a 15:00 y "Tarde" desde las 15:00.
- **"Mensual" va de fecha a fecha** (del 14 al 13 del mes siguiente), no por mes calendario.
- Se retiene el cupo 15 minutos (lo pide el encargo), "últimos cupos" desde 3, reserva hasta con 30 días de anticipación, máximo 10 personas, recordatorio 24 horas antes y aviso de renovación 5 días antes. Todos se cambian en Configuración.
- Hidrogimnasia de 12 clases es lunes, miércoles y viernes; la de 8 clases, martes y jueves (así aparece en el catálogo).
