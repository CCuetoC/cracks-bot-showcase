# Especificaciones del producto

Esta carpeta aplica una versión ligera de Specification-Driven Development (SDD). Una spec define el comportamiento que debe cumplirse antes de ampliar el código; no reemplaza los ADR ni intenta describir cada detalle visual.

## Cuándo crear o actualizar una spec

Se crea o actualiza una spec cuando un cambio:

- cruza más de una superficie (bot, Mini App, dashboard o API);
- modifica identidad, roles, tenant o datos sensibles;
- agrega una regla financiera, de asistencia o de horarios;
- requiere un nuevo contrato HTTP, evento o estado persistente;
- necesita criterios de aceptación reproducibles.

Los cambios puramente visuales pueden documentarse en el componente o en una issue, salvo que alteren el journey.

## Convenciones

- Cada requisito tiene un identificador estable (`FR-`, `SEC-`, `NFR-`).
- Los criterios de aceptación se escriben como escenarios verificables.
- `MUST`/`DEBE` es obligatorio; `SHOULD`/`DEBERÍA` es la recomendación por defecto; `MAY`/`PUEDE` es opcional.
- La spec enlaza rutas, tablas y ADRs relevantes.
- Una implementación incompleta se marca explícitamente como `Parcial` o `Pendiente`; no se presenta como funcionalidad terminada.
- Si cambia una decisión arquitectónica, primero se crea o actualiza un ADR y luego la spec.

## Flujo SDD

```text
Idea → Spec y criterios de aceptación → Revisión de diseño → Implementación → Verificación → Actualización de estado
```

Antes de programar un slice, se deben responder: quién puede ejecutarlo, qué datos lee/escribe, cómo se aísla el tenant, qué ocurre si falla una integración y cómo se verifica el resultado.

## Especificaciones iniciales

| Spec | Journey | Estado |
| --- | --- | --- |
| [0001](./0001-telegram-onboarding-portal.md) | Vinculación Telegram y portal familiar | Implementada |
| [0002](./0002-web-access-and-tenancy.md) | Acceso web, roles y aislamiento multitenant | Owner probado manualmente en Producción; guards de `coach` y tenant desplegados; falta evidencia cross-tenant/read-only |
| [0003](./0003-schedules-and-attendance.md) | Horarios, sesiones y asistencia | Asistencia owner/admin probada manualmente en Academia Piloto A, Producción; no hay flujo de entrenador por decisión de producto |
| [0004](./0004-payment-voucher-verification.md) | Voucher, consenso multimodelo y revisión manual | Happy path Gemini validado en Producción; excepciones con cobertura unitaria; primera purga programada pendiente |
| [0005](./0005-academy-activation-and-ux-copy.md) | Activación de academia y lenguaje visible | Flujos base owner probados manualmente en Producción; automatización E2E no configurada |
| [0006](./0006-platform-academy-lifecycle.md) | Administración, ciclo de vida y registro de eventos de academias | Registro de eventos actualizado en Producción; UI de estados recorrida por el usuario; pendiente verificación operativa de guards y aislamiento |
| [0007](./0007-athlete-enrollment-and-family-access.md) | Gestión de matrículas y acceso de familias | Código y migración `0010` desplegados en Producción; 2/2 tests de integración en QA; falta prueba funcional productiva con tenant sintético autorizado |

## Plantilla

Usa [`0000-template.md`](./0000-template.md) para una nueva spec. Actualiza este índice y `docs/project-status.md` cuando el estado cambie.
