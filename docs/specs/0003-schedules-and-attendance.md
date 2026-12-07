# SPEC-0003: Horarios, sesiones y asistencia

- Estado: Política de acceso y asistencia owner/admin desplegada; asistencia probada manualmente en Academia Piloto A, Producción
- Responsable: Equipo Cracks-Bot
- Última actualización: 2026-09-27
- Relacionada con: ADR-0002, ADR-0005, ADR-0007

## Objetivo

Permitir que una academia defina turnos recurrentes, genere sesiones concretas y registre asistencia desde el dashboard. Para el piloto, el dueño o administrador registra la asistencia; los entrenadores no reciben el bot ni acceso a la lista de atletas.

## Requisitos funcionales

- `FR-0201` Un `academy_owner` o `academy_admin` DEBE poder crear, editar y retirar reglas de horario de su academia.
- `FR-0202` Cada regla DEBE estar asociada a un `training_group` del mismo tenant.
- `FR-0203` La generación DEBE producir `training_sessions` concretas para un rango de fechas.
- `FR-0204` La asistencia DEBE guardarse con la sesión, atleta y academia correctos.
- `FR-0205` Una sesión cancelada no DEBE aceptar nuevas marcas de asistencia sin una acción explícita de recuperación.
- `FR-0206` El portal DEBE mostrar únicamente sesiones del atleta o hijos autorizados.
- `FR-0207` El owner o admin DEBE poder cancelar una sesión por feriado o reprogramarla a otra fecha.
- `FR-0208` Para el piloto, solo `academy_owner` y `academy_admin` PUEDEN consultar el roster y registrar asistencia; la política acordada NO permite entregar al entrenador una cuenta/bot con acceso a la lista de atletas.

## Seguridad e invariantes

- `SEC-0201` No se puede crear un horario usando un grupo de otra academia.
- `SEC-0202` El `academyId` siempre debe validarse contra la membership del actor.
- `SEC-0203` La mutación de asistencia debe ser idempotente para la combinación sesión/atleta.
- `SEC-0204` Las APIs de asistencia, la pantalla de roster y el menú de Telegram DEBEN aplicar la misma lista de roles autorizados; esconder un botón no sustituye el guard server-side.
- `SEC-0205` El rol histórico `coach` no DEBE recibir acceso al dashboard, APIs de academia, invitaciones de personal ni funciones del bot mientras esta política de producto esté vigente.

## Criterios de aceptación

### Escenario: crear y generar horario

- Dado un administrador con acceso a una academia y un grupo activo
- Cuando crea una regla lunes 16:00–17:30 y genera seis semanas
- Entonces se crean sesiones concretas para ese grupo sin duplicar sesiones existentes.

### Escenario: pase de lista por owner/admin

- Dado el dueño o un administrador autorizado de la academia
- Cuando marca presente, tardanza o falta
- Entonces la API persiste el estado y devuelve el resultado asociado al tenant correcto.

### Escenario: entrenador sin acceso a la lista

- Dado un usuario con rol `coach`
- Cuando abre dashboard, bot o API de asistencia
- Entonces no puede acceder a la aplicación de academia, al bot ni al roster, y no puede leer/guardar marcas.

### Escenario: grupo de otro tenant

- Dado un grupo perteneciente a la academia B
- Cuando un administrador de la academia A intenta usarlo
- Entonces la operación falla sin crear horario ni sesión.

## Contratos y persistencia

- APIs: `GET|POST|PATCH|DELETE /api/schedules`, `POST /api/schedules/generate`, `GET|POST|DELETE /api/schedules/exceptions`, `PATCH /api/sessions`, `GET|POST /api/attendance`.
- Entidades: `training_groups`, `training_group_schedules`, `schedule_exceptions`, `training_sessions`, `attendance`, `audit_logs`.

## Estado real de implementación

- La guarda compartida de membresía deniega `coach` incluso si una ruta conserva una lista de roles antigua; el rol también quedó fuera de invitaciones nuevas, dashboard, APIs de asistencia/horarios y menú de Telegram.
- La etiqueta `coach` permanece en el enum de PostgreSQL para no requerir una migración ni perder membresías históricas; esa membresía no da acceso a la app.
- La denegación de `coach` quedó desplegada en Producción (`dpl_<redacted>`, commit `44ea901`). El usuario confirmó que en Academia Piloto A, que también está en Producción, el owner inició sesión, creó grupos/atletas y registró asistencia. Esta es evidencia de prueba manual productiva, no de un sandbox aislado.
- Decisión de producto reafirmada el 2026-09-27: el entrenador no recibe cuenta, bot ni lista de atletas; no se requiere crear una identidad de entrenador para probar el journey. El dueño o administrador toma asistencia.

## Pendientes

- La asistencia manual owner/admin está probada; no se reportó una verificación repetida de idempotencia ni de cancelación/reprogramación. Si se certifican, hacerlas con una sesión de prueba controlada y considerar que Academia Piloto A es Producción, no sandbox.
- Validar zonas horarias distintas de `America/Lima` antes de ampliar el producto a otras regiones.
- No hay un pendiente de producto que requiera acceso del entrenador. Las membresías históricas `coach` deben seguir denegadas por pruebas/regresiones de permisos.

## Alineación UX Writing 2026-09-20

- Horarios incluye la gestión de grupos: crear, editar y activar/desactivar grupos antes de generar sesiones.
- Los estados vacíos explican que un grupo es necesario para matricular atletas y crear sesiones.
- Los formularios muestran etiquetas persistentes, instrucciones y foco perceptible; las reglas siguen validándose contra el tenant en servidor.
