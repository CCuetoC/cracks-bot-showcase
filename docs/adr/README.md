# Architecture Decision Records

Este directorio registra decisiones arquitectónicas importantes de Cracks-Bot. Cada ADR explica el contexto, las restricciones originales, la decisión, sus consecuencias y las condiciones que obligarían a reevaluarla.

## Guía de lectura

- [`DESIGN.md`](../../DESIGN.md): sistema visual, tokens y reglas de UI.
- [`../architecture.md`](../architecture.md): arquitectura técnica, límites de módulos y seguridad.
- [`../project-status.md`](../project-status.md): avance verificable, pendientes y criterio para pasar a piloto.
- [`../specs/README.md`](../specs/README.md): especificaciones y criterios de aceptación bajo SDD.

Los ADR registran decisiones relativamente estables. Las specs describen el comportamiento que debe cumplirse y el README explica cómo arrancar y operar el repositorio.

## Decisiones

| ADR | Decisión | Estado |
| --- | --- | --- |
| [0001](./0001-modular-monolith-nextjs-vercel.md) | Monolito modular con Next.js y Vercel | Aceptada |
| [0002](./0002-shared-postgres-multitenancy.md) | Multitenancy con PostgreSQL compartido y aislamiento por academia | Aceptada |
| [0003](./0003-authentication-boundaries.md) | Telegram para usuarios finales y Google OAuth para personal web autorizado | Reemplazada en sesiones por 0009 |
| [0004](./0004-telegram-interface-and-mini-app.md) | Menú visual de Telegram y Mini App | Aceptada |
| [0005](./0005-neon-drizzle-connection-strategy.md) | Neon + Drizzle con pool runtime y conexión directa para migraciones | Aceptada |
| [0006](./0006-ai-voucher-verification.md) | Gemini como verificador asistido con reglas deterministas | Superada por 0011 |
| [0007](./0007-separation-of-concerns.md) | Límites de módulos y separación de responsabilidades | Aceptada |
| [0008](./0008-private-voucher-storage.md) | Almacenamiento privado de imágenes de vouchers con Neon Object Storage | Aceptada |
| [0009](./0009-neon-managed-auth.md) | Neon Auth administrado para autenticación web | Aceptada |
| [0010](./0010-atomic-payment-transactions.md) | Transacciones atómicas para vouchers y conciliación | Aceptada |
| [0011](./0011-dual-provider-voucher-consensus.md) | Consenso de dos proveedores para validar vouchers | Aceptada |

## Convenciones

- No se edita una decisión aceptada silenciosamente; si cambia, se crea un nuevo ADR que la sustituye.
- Las rutas, nombres de módulos y credenciales reales no se guardan en los ADRs.
- Las decisiones de implementación menores pertenecen al código o al README, no a un ADR.
- El `Contexto` debe conservar las restricciones que existían al decidir: tiempo, presupuesto, infraestructura y dependencias. Si un dato no fue fijado, se declara como no definido en vez de inventarlo retrospectivamente.
- Todo ADR debe incluir `### Disparador de reevaluación (Review Trigger)` al final de `## Consecuencias`, con entre uno y tres criterios observables o medibles.
- Un Review Trigger inicia una revisión; no cambia automáticamente la decisión ni obliga a separar servicios o sustituir una dependencia.
- Un ADR puede estar aceptado aunque existan tareas de implementación pendientes; en ese caso se documenta el estado en `## Pendientes`.

## Crear un ADR

Duplica [0000-template.md](./0000-template.md), asigna el siguiente número disponible y enlázalo en esta página.
