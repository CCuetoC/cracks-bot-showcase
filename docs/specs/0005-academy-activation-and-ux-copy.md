# SPEC-0005: Activación de academia y lenguaje visible

- Estado: Implementada y desplegada; pendiente validación E2E autenticada
- Responsable: Equipo Cracks-Bot
- Última actualización: 2026-09-20
- Relacionada con: SPEC-0002, SPEC-0003, SPEC-0004, ADR-0002, ADR-0011

## Objetivo

Permitir que el propietario de una academia llegue al primer valor sin asistencia externa: configurar sus datos, crear grupos, registrar atletas, generar cargos, preparar horarios, invitar perfiles de Telegram y revisar la primera asistencia o comprobante.

## Actores y superficies

- Propietario o administrador de academia: dashboard web, `/settings`, `/schedules`, `/families` y `/payments`.
- Propietario de la plataforma: `/platform` y control de academias.
- Apoderado o atleta adulto: bot de Telegram y portal `/portal` dentro de Telegram.
- Los enums, roles y estados técnicos permanecen en código; el producto muestra copy en español peruano.

## Contratos funcionales

- `FR-0501` El dashboard DEBE calcular un checklist desde grupos, atletas, matrículas, cargos, horarios, sesiones, invitaciones, asistencia y comprobantes existentes; no se crea una tabla de onboarding.
- `FR-0502` El propietario DEBE poder crear o editar un grupo mediante `POST|PATCH /api/groups`.
- `FR-0503` El propietario DEBE poder crear un atleta y su matrícula en una transacción mediante `POST /api/academy/athletes`; el cargo del periodo actual debe ser idempotente.
- `FR-0504` El propietario DEBE poder generar una invitación Telegram por atleta mediante `POST /api/academy/invitations`; para varios hijos se generan invitaciones consecutivas.
- `FR-0505` La interfaz DEBE mostrar una acción real o explicar el siguiente paso en cada estado vacío.
- `FR-0506` La interfaz DEBE traducir estados de academia, suscripción, comprobante, cargo, sesión, membresía y roles mediante `lib/ui/copy.ts`.
- `FR-0507` La exportación de familias DEBE descargar CSV con los resultados actuales de búsqueda.
- `FR-0508` La aplicación DEBE informar que la IA extrae y compara señales; la revisión humana continúa siendo el control final para excepciones.

## Seguridad e invariantes

- `SEC-0501` `academyId`, `athleteId`, `groupId`, `role` y campos de invitación son referencias no confiables; la autorización se deriva del actor autenticado.
- `SEC-0502` El alta de atleta valida que el grupo activo pertenezca a la misma academia y ejecuta atleta, matrícula y cargo dentro de una transacción.
- `SEC-0503` Las invitaciones Telegram solo apuntan a atletas activos de la academia autorizada y mantienen `email = null`.
- `SEC-0504` La UX no sustituye ninguna comprobación server-side ni permite usar modo demo en producción.

## Copy y estados

La capa `lib/ui/copy.ts` es la fuente común para estados y roles visibles. Algunos contratos principales son:

- `trialing` → “En prueba”; `active` → “Activa”; `suspended` → “Suspendida”; `archived` → “Archivada”.
- `pending_review` → “Recibido · pendiente de revisión”; `needs_review` → “Requiere revisión adicional”; `verified` → “Verificado y aplicado”.
- `partial` y `overdue` incluyen el saldo restante cuando está disponible.
- La IA se presenta como “Verificación automática y revisión manual”, nunca como autoridad financiera única.

## Criterios de aceptación

### Academia nueva

- Dado un tenant sin registros operativos
- Cuando el propietario abre el dashboard
- Entonces ve un checklist con el primer paso disponible y vínculos a acciones reales, no métricas ficticias.

### Alta de atleta

- Dado un grupo activo del tenant
- Cuando el propietario registra nombres, grupo y tarifa
- Entonces se crean atleta, matrícula y cargo del periodo dentro de una transacción; si falla una escritura no queda un registro incompleto.

### Varias vinculaciones Telegram

- Dado un guardian con más de un hijo
- Cuando el propietario genera un enlace por atleta
- Entonces cada enlace puede compartirse por separado y todos quedan limitados a la academia correcta.

### Pago excepcional

- Dado un comprobante con discrepancia o proveedor no disponible
- Cuando se muestra en la cola de revisión
- Entonces aparece un estado comprensible, se puede abrir el comprobante con URL firmada y aprobar o rechazar requiere confirmación; rechazar exige motivo.

### Accesibilidad

- Dado un usuario de teclado o lector de pantalla
- Cuando navega dashboard, portal, formularios o revisión de pagos
- Entonces encuentra un enlace para saltar al contenido, etiquetas visibles, foco perceptible, estados anunciados y controles seleccionables con estado semántico.

## Verificación

- Unit: mapas de copy y pluralización en `tests/unit/ux-copy.test.ts`.
- Local: `pnpm lint`, `pnpm test:unit`, `pnpm build`, `git diff --check`.
- Producción pendiente: journey de academia nueva, varios hijos, atleta adulto, pagos y cross-tenant en móvil/teclado.
