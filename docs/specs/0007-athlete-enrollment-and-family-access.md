# SPEC-0007: Matrículas y acceso de familias

- Estado: Implementado y desplegado en Producción; migración y pruebas automatizadas aprobadas. El usuario está realizando las pruebas funcionales de la nueva interfaz; aceptación pendiente de su reporte.
- Responsable: Equipo Cracks-Bot
- Última actualización: 2026-09-28
- Relacionada con: ADR-0002, ADR-0004, ADR-0007

## Objetivo

Administrar pausas, bajas y reingresos deportivos sin borrar perfiles ni su historial; controlar por separado el acceso de apoderados a Telegram y al portal.

## Actores y precondiciones

- Actor operativo: `academy_owner` o `academy_admin` con membresía activa en la academia.
- Autenticación del personal: sesión web; Telegram `initData` firmado para apoderados y atletas adultos.
- Toda matrícula, vínculo, cargo y perfil debe pertenecer a la academia de la sesión autenticada.
- El entrenador no es actor del sistema y no recibe cuenta, bot ni roster.

## Requisitos funcionales

- `FR-0701` Una matrícula DEBE tener estado `active`, `paused` o `ended`. Pausar conserva la misma matrícula y su tarifa; reactivarla la vuelve a habilitar sin crear una matrícula nueva.
- `FR-0702` Una matrícula `paused` NO DEBE aparecer en nuevos rosters/sesiones ni generar cargos nuevos. La familia vinculada conserva el estado de cuenta, comprobantes e historial y PUEDE enviar un comprobante solo para un saldo abierto.
- `FR-0703` Dar de baja a un atleta DEBE cerrar todas sus matrículas `active` o `paused`, marcar el perfil fuera de la operación normal y conservar el perfil, los vínculos familiares, asistencias y datos financieros. No existe borrado físico.
- `FR-0704` Reingresar a un atleta dado de baja DEBE reactivar el mismo perfil y crear una matrícula nueva con nueva fecha, grupo y tarifa; las matrículas y cargos previos no se reescriben. No se debe duplicar un cargo del mismo atleta y periodo; si ya existe, permanece como obligación histórica y la tarifa nueva rige los periodos que todavía no tienen cargo.
- `FR-0705` Una academia NO DEBE tener más de una matrícula `active` o `paused` para el mismo atleta y grupo, pero PUEDE conservar varios ciclos `ended`.
- `FR-0706` Suspender una membresía de apoderado DEBE bloquear su acceso a todos los hijos vinculados en esa academia sin modificar matrículas, cargos o pagos. Reactivarla restaura el acceso autorizado existente.
- `FR-0707` La deuda NO DEBE suspender automáticamente al apoderado ni impedir el acceso al portal/estado de cuenta.
- `FR-0708` Desvincular a un apoderado de un atleta DEBE afectar solo ese vínculo. Si era su último vínculo activo en la academia, el sistema DEBE revocar su membresía y desactivar el binding de Telegram de esa academia.
- `FR-0709` Mientras el vínculo familiar siga activo y la membresía esté activa, Telegram y el portal DEBEN conservar el historial financiero del atleta pausado o dado de baja. No deben mostrarle clases sin matrícula activa ni crearle cargos nuevos; el envío de comprobantes requiere al menos un cargo con saldo abierto.
- `FR-0710` La respuesta de Familias DEBE incluir únicamente los identificadores y estados necesarios para gestionar perfiles, matrículas y vínculos; NO DEBE ampliar la exposición de email, teléfono o identificadores de Telegram.

## Seguridad e invariantes

- `SEC-0701` Cada mutación DEBE autenticar al actor en el servidor y exigir rol owner/admin de la misma academia; `academyId` e IDs recibidos del cliente son referencias no confiables.
- `SEC-0702` Cada lectura o mutación de recursos debe limitarse por academia, perfil, matrícula y vínculo familiar. Un ID de otro tenant no debe revelar si el registro existe.
- `SEC-0703` La transición de matrículas, estado del atleta, membresía y vínculo debe escribirse en una transacción junto con el evento de auditoría correspondiente.
- `SEC-0704` Las rutas Telegram y portal DEBEN comprobar membresía `active` y vínculo familiar vigente en cada operación, incluso si el cliente oculta acciones.
- `SEC-0705` La elegibilidad para subir comprobante DEBE verificarse de nuevo en servidor contra un cargo no pagado, no condonado ni cancelado del periodo indicado; el saldo no puede ser cero ni excederse.
- `SEC-0706` Suspender una membresía corta todos sus perfiles familiares en ese tenant; no altera bindings ni otros tenants. Desvincular un hijo no afecta a sus hermanos.

## Criterios de aceptación

### Escenario: pausar y reactivar matrícula

- Dada una matrícula activa
- Cuando el owner/admin la pausa
- Entonces deja de generar cargos y de figurar en nuevas clases, conserva tarifa, saldo e historial, y el apoderado aún puede pagar un cargo abierto. Al reactivarla, vuelve a clases/cargos futuros sin duplicar cargos pasados.

### Escenario: baja y reingreso

- Dado un atleta con matrículas activas o pausadas y cargos/asistencias históricos
- Cuando el owner/admin lo da de baja
- Entonces todas esas matrículas quedan `ended`, el atleta sale del roster y no se borran cargos, pagos, comprobantes, asistencias ni vínculos.
- Cuando vuelve a matricularlo
- Entonces se crea una nueva matrícula con fecha y tarifa nuevas; el ciclo anterior queda `ended` y un cargo ya existente en el mismo periodo no se duplica.

### Escenario: apoderado con más de un hijo

- Dado un apoderado activo vinculado a dos hijos
- Cuando se desvincula del primero
- Entonces conserva acceso al segundo y el primer vínculo queda registrado como revocado.
- Cuando se suspende al apoderado
- Entonces pierde acceso a todos sus hijos de esa academia sin cambiar sus matrículas ni deudas; al reactivarlo, recupera únicamente los vínculos que sigan activos.

### Escenario: último vínculo

- Dado un apoderado cuyo único vínculo activo en una academia es con un atleta
- Cuando el owner/admin lo desvincula
- Entonces el vínculo queda inactivo, la membresía se revoca y Telegram deja de autorizar esa academia. Una invitación posterior puede volver a establecer el vínculo.

### Escenario: atleta pausado o dado de baja con saldo

- Dado un perfil familiar autorizado con matrículas pausadas o terminadas y un cargo pendiente
- Cuando consulta Telegram o el portal
- Entonces puede consultar cargos, pagos y comprobantes, pero no ve clases nuevas; puede iniciar un pago para el cargo pendiente.
- Dado que no existe saldo abierto o el saldo fue pagado/condonado/cancelado
- Cuando intenta subir un voucher por API
- Entonces el servidor lo rechaza y no almacena una nueva imagen.

### Escenario: permisos e aislamiento

- Dado un usuario sin rol owner/admin, una membresía suspendida o un recurso de otra academia
- Cuando intenta cambiar matrícula, atleta, apoderado o vínculo
- Entonces el servidor responde denegado/sin recurso y no modifica datos ni auditoría del tenant ajeno.

## Contratos y persistencia

- API: `POST /api/academy/enrollments` (`pause` / `reactivate`), `PATCH /api/academy/athletes` (`end` / `reenroll`), `PATCH /api/academy/families` (`suspend_guardian` / `reactivate_guardian` / `unlink`), `GET /api/academy/families`.
- API de pagos: `POST /api/payments/verify` y envío Telegram; deben validar saldo pendiente.
- Entidades: `enrollments`, `athletes`, `guardian_athletes`, `academy_memberships`, `telegram_bindings`, `billing_charges`, `payment_receipts`, `payment_allocations`, `attendance`, `audit_logs`.
- No hay borrado físico de atletas ni guardianes; el vínculo familiar se marca inactivo con fecha.
- La unicidad actual de cargo por atleta/academia/periodo se conserva; reingresar no crea un segundo cargo para el mismo mes.

## Observabilidad y auditoría

- Registrar pausa, reactivación, baja, reingreso, suspensión/reactivación de apoderado y desvinculación en `audit_logs`, dentro de la misma transacción que cambia el estado.
- Registrar el estado anterior/nuevo y las referencias necesarias; no incluir PII innecesaria ni secretos.

## Verificación y estado de release

- `0010_enrollment_family_lifecycle` quedó aplicada en Neon QA y Producción. Producción tiene registrada la nueva columna/enum de estado, el retiro de `is_active` legacy y 11 migraciones.
- `pnpm test:integration`: 2/2 aprobadas en Neon QA, con identificadores sintéticos en una transacción con `ROLLBACK`; cubren pausa/reactivación, baja/nuevo ciclo, saldos e historial, unicidad, evitar cargos duplicados, suspensión/reactivación familiar, desvinculación y revocación al retirar el último vínculo.
- `pnpm lint`, `pnpm test:unit` (43/43), `pnpm build` y `git diff --check` pasaron antes de publicar.
- La implementación se publicó por GitHub en la rama `main`; el deployment de código `dpl_<redacted>` quedó `READY` en Producción. El health check respondió HTTP 200 con Neon conectado. La posterior actualización documental también generó un deployment de Producción `READY`.
- El usuario revisó visualmente la nueva pantalla y la encontró mucho mejor. Sus pruebas funcionales siguen en curso; no se marca aún la aceptación manual como completa.
## Pendientes

- La aceptación funcional de la nueva pantalla está pendiente del reporte del usuario. No ejecutar pruebas automatizadas con Contacto Piloto, Academia Piloto A ni comprobantes reales.
