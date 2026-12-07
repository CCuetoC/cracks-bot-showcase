# Cracks-Bot

> **Nota:** Versión showcase sanitizada (código y ADRs reales; credenciales, URLs productivas y datos de piloto reemplazados por placeholders).

Base operativa del SaaS B2B2C para academias de formación deportiva en Perú. Centraliza el pase de lista desde Telegram, el seguimiento de mensualidades y la revisión multimodelo de comprobantes de Yape/Plin. El modelo no está limitado a fútbol: una academia puede representar cualquier disciplina formativa.

La documentación está separada por responsabilidad: [DESIGN.md](./DESIGN.md) define el sistema visual, [docs/architecture.md](./docs/architecture.md) explica la arquitectura técnica, [docs/adr/README.md](./docs/adr/README.md) registra decisiones y [docs/specs/README.md](./docs/specs/README.md) contiene las especificaciones SDD.

## Estado actual

Producción contiene la gestión de matrículas y acceso familiar y la pantalla simplificada de “Familias y atletas”. El cambio de interfaz fue visto por el usuario en Producción, quien indicó que luce mucho mejor; sus pruebas funcionales siguen en curso y se actualizará este estado cuando comparta el resultado.

El código de esa mejora pasó lint, 43/43 pruebas unitarias, 2/2 pruebas de integración con datos sintéticos revertidos en Neon QA, build y `git diff --check`. La migración `0010` ya está aplicada en Neon de Producción. El registro de releases y pendientes está en [`docs/project-status.md`](./docs/project-status.md).

La ruta de publicación está fijada: GitHub `CCuetoC/cracks-bot`, rama `main`, con despliegue automático de Vercel a Producción. El 2026-09-28 la implementación se publicó en el dominio [app.example.com](https://app.example.com); el health check respondió HTTP 200 y Neon estaba conectado.

En Producción también se confirmó el acceso web del owner de Academia Piloto A, creación de grupos y atletas, asistencia registrada por el dueño, y suspensión, archivo y reactivación de la academia. El usuario confirmó que Telegram bloquea las acciones operativas durante suspensión/archivo y recupera el acceso al reactivar. En un voucher nuevo, Gemini 3.5 y 3.6 coincidieron y el cargo quedó pagado; el comprobante anterior de Usuario Prueba permanece en revisión manual, sin alteraciones.

El entrenador no es usuario de la aplicación: no recibe cuenta, bot ni acceso al roster; el dueño o administrador toma asistencia. Las pruebas automatizadas nunca deben usar Academia Piloto A, Contacto Piloto ni comprobantes reales como datos de prueba.
## Stack

- Next.js 16 con App Router, TypeScript y Tailwind CSS 4.
- PostgreSQL serverless en Neon mediante Drizzle ORM y `@neondatabase/serverless`; Pool transaccional solo para conciliación.
- grammY para el webhook de Telegram.
- `@google/genai` para extraer datos visibles de vouchers.
- Preparado para funciones Node.js en Vercel.

## Primer arranque

```bash
pnpm install
pnpm dev
```

En Windows, copia `.env.example` a `.env.local` solo si todavía no existe y completa las variables para tu ambiente. No sobrescribas un `.env.local` existente ni compartas sus valores.

```bash
Copy-Item .env.example .env.local
```

Variables principales:

```env
DATABASE_URL=postgresql://...
DATABASE_URL_UNPOOLED=postgresql://...
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=
CRON_SECRET=
GEMINI_API_KEY=
GEMINI_PRIMARY_MODEL=gemini-3.5-flash-lite
GEMINI_SECONDARY_API_KEY=
GEMINI_SECONDARY_MODEL=gemini-3.6-flash
AI_PRIMARY_PROVIDER=gemini
AI_SECONDARY_PROVIDER=
GROQ_API_KEY=
GROQ_MODEL=qwen/qwen3.8-27b
OPENROUTER_API_KEY=
OPENROUTER_MODEL=meta/muse-spark-1.3
OPENROUTER_API_URL=https://openrouter.ai/api/v1
NEXT_PUBLIC_APP_URL=http://localhost:3000
TELEGRAM_BOT_USERNAME=
NEON_STORAGE_BUCKET=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_ENDPOINT_URL_S3=
AWS_REGION=us-east-2
```

`AI_SECONDARY_PROVIDER` vacío significa que no hay segundo proveedor configurado y, por tanto, no hay consenso automático. Las variables de Groq/OpenRouter son opciones, no requisitos si el segundo proveedor elegido es Gemini. Para ver todos los nombres, valores predeterminados y variables de seed, usa [`.env.example`](./.env.example). Las variables sin el prefijo `NEXT_PUBLIC_` se mantienen del lado servidor. No subas `.env.local` ni credenciales de Neon al repositorio.

`DATABASE_URL` usa el host `-pooler` para la aplicación en Vercel. `DATABASE_URL_UNPOOLED` se reserva para `db:migrate` y operaciones de esquema.

### Acceso web y roles

La Mini App y el panel web usan identidades distintas:

- Usuarios finales: Telegram Web App con initData firmado por Telegram.
- Dueños y administradores de academia: Neon Auth con Google, con una invitación o membresía previa.
- Dueño y equipo de Cracks-Bot: Neon Auth y platform_members.

Para habilitar el acceso web:

1. En Neon Console abre `Auth > Configuration` y activa Google.
2. Agrega `http://localhost:3000` y `https://app.example.com` en trusted domains.
3. Copia el `Auth URL` de Neon a `NEON_AUTH_BASE_URL`.
4. Genera un valor aleatorio de al menos 32 caracteres para `NEON_AUTH_COOKIE_SECRET`.
5. Define `PLATFORM_OWNER_EMAIL` con el correo Google del dueño del SaaS.

Neon Auth administra OAuth, cookies y sesiones. La aplicación solo vincula el usuario autenticado con `users.neon_auth_user_id` y aplica `platform_members` y `academy_memberships` para autorización.

El primer acceso del correo configurado en PLATFORM_OWNER_EMAIL crea el usuario platform_owner. Los demás usuarios deben ser invitados como personal de una academia. Los roles guardian y athlete no obtienen dashboard web: siguen entrando por Telegram.

Los entrenadores no reciben acceso a la aplicación ni al bot. El owner/admin de la academia registra la asistencia. Las imágenes privadas de vouchers se retienen 45 días; el registro de pago y su auditoría se conservan.

`APP_DEMO_MODE=true` solo permite visualizar las pantallas demo durante desarrollo local. No se habilita en producción. En producción, `/portal` no muestra datos demo cuando Telegram no entrega una sesión válida.

## Modelo B2B2C y multitenancy

La base de datos separa la identidad global de los contextos de negocio:

- `users` es la identidad global de una persona; no contiene `academy_id`.
- `platform_members` define tu equipo operador del SaaS y habilita el `Control plane` en `/platform`.
- `academies` representa cada academia cliente (tenant B2B).
- `academy_memberships` asigna un rol distinto por academia al mismo usuario.
- `guardian_profiles` y `guardian_athletes` modelan el lado B2C: apoderados y sus hijos.
- `training_group_schedules` define los turnos recurrentes por grupo; `training_sessions` guarda las sesiones reales generadas para asistencia y portal.
- Las tablas operativas (`athletes`, `training_groups`, `training_sessions`, `attendance`, `payment_receipts`, etc.) incluyen `academy_id` para aislar los datos por tenant.

Roles de plataforma:

- `platform_owner`: propietario del SaaS y acceso total al dashboard `/platform`.
- `platform_admin`: administración operativa de tenants.
- `platform_support`: soporte sin permisos de administración global.

Roles dentro de una academia:

- `academy_owner`: responsable principal del tenant.
- `academy_admin`: administración operativa.
- `finance`: cobranzas y revisión de comprobantes.
- `coach`: rol histórico/compatibilidad; no tiene acceso a la app ni al bot. No asignar este rol como autorización operativa.
- `athlete`: atleta adulto con portal propio; no requiere apoderado.
- `viewer`: lectura de reportes.
- `guardian`: portal B2C de sus hijos; no accede al dashboard interno.

**Regla operativa:** los entrenadores no reciben acceso a la aplicación, al bot ni a la lista de atletas. El dueño/administrador de la academia registra la asistencia desde la web; el rol `coach` se conserva solo por compatibilidad de datos, pero los guards desplegados deniegan su acceso. No se requiere una cuenta/journey de entrenador: no es un usuario del producto (ver [SPEC-0003](./docs/specs/0003-schedules-and-attendance.md)).

El dominio está modelado en [`db/schema.ts`](./db/schema.ts) y actualmente cuenta con 27 tablas y 24 enums: academias, suscripciones, membresías, invitaciones, usuarios, roles de plataforma, perfiles de apoderados, atletas menores y adultos, grupos, reglas de horarios, excepciones, sesiones, cargos mensuales, asignaciones de pagos, comprobantes, archivos, notificaciones, vínculos de Telegram, flujos conversacionales y auditoría. Las tablas legacy de autenticación propia se conservan temporalmente; el flujo activo usa Neon Auth y el vínculo `users.neon_auth_user_id`. Un atleta adulto puede tener un `user_id` propio dentro de su academia, usar el rol `athlete` y operar sin `guardian_profile`. Las relaciones críticas incluyen claves compuestas por `academy_id`, evitando cruces accidentales entre tenants en asistencia, matrículas, cobranzas, comprobantes, asignaciones y vínculos de Telegram.

Las once migraciones versionadas (`0000` a `0010`) están generadas. La `0008` agrega excepciones de calendario y permite invitaciones Telegram sin correo. La `0009` agrega `consensus` como fuente de verificación de vouchers. La `0010` agrega el ciclo de vida de matrículas y vínculos de acceso familiar; ya está aplicada en Producción. Para atletas adultos, la invitación incluye `athlete_id` y el enlace de Telegram vincula el usuario al atleta correcto. Para regenerar y aplicar cambios futuros:

```bash
pnpm db:generate
pnpm db:migrate
```

`DATABASE_URL` usa el pooler para la aplicación; `DATABASE_URL_UNPOOLED` se usa para `db:migrate`. La migración sí modifica Neon y no se ejecuta automáticamente durante el build.

## Rutas principales

- `/login` — acceso web de dueños, administradores y personal autorizado mediante Google.
- `/` — dashboard operativo de la academia activa con indicadores, asistencia rápida, deudas y actividad.
- `/platform` — dashboard propio del `platform_owner` para gestionar academias, miembros, estados y auditoría.
- `/attendance` — pase de lista por grupo.
- `/schedules` — configuración de turnos semanales y generación de calendario.
- `/families` — reporte de cobranzas y seguimiento.
- `/payments` — cola de comprobantes con apertura privada, asignación manual y rechazo auditado.
- `/portal` — vista mobile-first del apoderado o atleta adulto para clases, estado de cuenta y carga de vouchers.
- `GET /api/health` — health check de la aplicación y Neon.
- `GET /api/cron/voucher-retention` — purga diaria protegida por `CRON_SECRET`; elimina solo imágenes con más de 45 días y conserva recibo/auditoría. Se programa desde `vercel.json` y no se debe invocar manualmente con credenciales durante las pruebas.
- `GET|POST /api/attendance` — consulta roster y guarda lotes de asistencia con `sessionId` real.
- `GET|POST|PATCH|DELETE /api/schedules` — administra reglas de horarios por academia.
- `POST /api/schedules/generate` — genera sesiones concretas para un rango de fechas.
- `GET|POST|DELETE /api/schedules/exceptions` — administra feriados y reprogramaciones.
- `GET /api/groups` — lista los grupos disponibles para configurar horarios.
- `PATCH /api/sessions` — ajusta una sesión puntual o la cancela.
- `POST /api/payments/verify` — recibe, guarda y analiza un voucher desde Telegram/Mini App.
- `GET /api/payments` — devuelve la cola y cargos candidatos del tenant activo.
- `PATCH /api/payments/review` — aprueba/rechaza y asigna manualmente un comprobante.
- `GET /api/payments/file` — entrega una URL firmada temporal a personal autorizado.
- `POST /api/telegram/portal` — valida el `initData` firmado por Telegram antes de cargar el portal familiar.
- `POST /api/telegram/webhook` — endpoint para el webhook de grammY.

## Canales de acceso B2B2C

El cliente comercial de Cracks-Bot es la academia. El enlace que se comparte con su dueño o administrador es:

```text
https://app.example.com/login
```

Ese enlace abre el acceso web con Google. Después de autenticarse, el servidor deriva el destino por rol: el personal de academia entra a `/`, mientras que el equipo con `platform_owner` o `platform_admin` entra a `/platform`. La elección visual de un canal nunca concede permisos.

Los apoderados y atletas no reciben el enlace web ni crean una cuenta Google para operar. La academia les comparte una invitación de Telegram, normalmente con un deep link como `https://t.me/<bot>?start=<token>`. Telegram valida la identidad y la invitación vincula al usuario con la academia y el atleta correspondiente.

En desarrollo local, `APP_DEMO_MODE=true` permite navegar las pantallas sin datos iniciales. Fuera de ese modo, el dashboard y la configuración de horarios muestran datos de Neon o estados vacíos/error reales cuando no existe una academia seleccionada. En producción, la Mini App exige la sesión de Telegram y muestra un estado vacío si el usuario todavía no está vinculado; nunca sustituye esa cuenta por María, Mateo u otros datos ficticios.

## Telegram en producción

Después de desplegar en Vercel y configurar `TELEGRAM_BOT_TOKEN`, registra el webhook con la API oficial de Telegram:

```text
https://api.telegram.org/bot<TU_TOKEN>/setWebhook?url=https://<tu-dominio>/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>
```

El bot usa un menú visual con botones inline para las acciones normales. `/start`, `/menu`, `/asistencia` y `/deudas` quedan como fallback técnico para recuperación o pruebas; el usuario no necesita escribirlos.

El flujo de comprobante es persistente y multitenant:

1. El apoderado pulsa `Registrar pago`.
2. Si tiene varias academias, selecciona el tenant; si tiene varios hijos, selecciona el alumno.
3. Elige Yape/Plin y confirma el monto.
4. El bot queda en estado `awaiting_voucher` y acepta una foto o documento de imagen.
5. El voucher se registra en `payment_receipts`, se guarda en Object Storage, se procesa con el consenso configurado y se valida el número de operación por academia.

El enlace inicial puede usar un deep link de Telegram (`https://t.me/<bot>?start=<token>`). El endpoint de `/start` valida el token contra `academy_invitations`, crea o activa la membresía, crea el perfil de guardian cuando corresponde y registra `telegram_bindings` para el tenant correcto.

El estado conversacional se guarda en `telegram_flow_sessions`, no en memoria, para que funcione correctamente con webhooks serverless en Vercel. El menú puede abrir `/portal` como Mini App cuando `NEXT_PUBLIC_APP_URL` usa HTTPS; en local se mantiene el menú de comandos porque Telegram no puede abrir `localhost` como Web App.

Los handlers están en [`lib/telegram/bot.ts`](./lib/telegram/bot.ts) y la lógica persistente del flujo en [`lib/telegram/flow.ts`](./lib/telegram/flow.ts).

El menú se adapta al vínculo y rol: usuarios finales vinculados ven pagos, perfiles, clases y estado de cuenta. Los entrenadores no reciben el bot; las acciones internas de asistencia se gestionan desde el dashboard del dueño/administrador.

La venta de uniformes/camisetas queda fuera del MVP: la academia y las familias coordinan directamente con el proveedor externo.

## Publicación en Producción

El repositorio `CCuetoC/cracks-bot` ya está conectado con Vercel. La rama `main` es la rama de Producción configurada; un cambio aprobado que llega a `main` inicia el despliegue automático en Vercel y actualiza `https://app.example.com`.

Flujo normal de release:

1. Ejecutar las verificaciones relevantes y revisar el diff.
2. Publicar el commit aprobado en `main` mediante GitHub.
3. Comprobar en Vercel que el deployment de ese commit termina en `READY`, con destino `production`.
4. Comprobar el dominio estable y `/api/health`; la aceptación visual y funcional de una ruta autenticada se registra por separado.

No usar Vercel CLI/API para publicar. Las pruebas de integración usan Neon QA y datos sintéticos; mantienen sus credenciales separadas de Producción. Los cambios de esquema se aplican mediante migraciones Drizzle revisadas y requieren autorización explícita antes de modificar Neon de Producción.

En Vercel, las variables de Producción incluyen base de datos, Telegram, URL pública, Neon Auth, propietario de plataforma, almacenamiento privado, `CRON_SECRET` y el proveedor primario/secundario aprobados. Verifica disponibilidad de los proveedores antes de habilitar cambios de comportamiento de pagos.
La purga está configurada con `0 9 * * *` (09:00 UTC). En el plan Hobby la hora de ejecución puede variar hasta 59 minutos; no se ha invocado manualmente ni se ha observado aún su primera ejecución programada.

Para comparar las cuatro configuraciones de benchmark de visión con la misma imagen —Gemini 3.5, Gemini 3.6, Groq/Qwen y OpenRouter/Muse Spark— configura las claves necesarias solo en un ambiente de prueba y ejecuta:

```bash
pnpm ai:benchmark -- ./ruta/al/voucher.jpg 180 yape
```

El benchmark es solo de desarrollo y no modifica pagos ni cargos.

Para separar autenticación/modelo de la capacidad de visión, existe una prueba de texto puro. No envía imágenes ni modifica pagos:

```bash
pnpm ai:text-benchmark
```

Si necesitas probar Gemini y Groq sin enviar una solicitud a OpenRouter, puedes excluirlo temporalmente:

```bash
pnpm ai:text-benchmark -- --skip-openrouter
```

Para probar OpenRouter de forma aislada con Muse Spark:

```bash
pnpm ai:text-benchmark -- --only=openrouter --model=meta/muse-spark-1.3
```

El benchmark solo reporta estado, modelo y una vista previa sanitizada; nunca muestra API keys.

Para comparar temporalmente variantes de Gemini con la credencial secundaria, sin modificar el entorno:

```bash
pnpm ai:text-benchmark -- --only=gemini --gemini-role=secondary --model=gemini-3.6-flash
```

Repite el comando cambiando únicamente el valor de `--model`.
Para comprobar únicamente conectividad sin enviar datos personales, puedes usar:

```bash
pnpm ai:benchmark -- --neutral 180 yape
```

`--neutral` usa una imagen sintética; no sirve para evaluar la precisión del OCR.

## Estructura

```text
app/
  (dashboard)/          UI operativa de la academia
  api/                   health, asistencia, pagos y Telegram
  portal/                portal de apoderados
components/              superficies de UI por dominio
db/                      schema y cliente Drizzle/Neon
lib/                     datos demo, configuración, IA y bot
drizzle.config.ts        configuración de migraciones
```

## Calidad local

```bash
pnpm lint
pnpm build
pnpm test:unit
```

El smoke test de integración es explícitamente de solo lectura y se ejecuta contra una rama Neon de prueba:

```bash
pnpm test:integration
```

Consulta [`tests/integration/README.md`](./tests/integration/README.md) para inyectar `RUN_INTEGRATION_TESTS=true` e `INTEGRATION_DATABASE_URL`. No lo ejecutes contra Production.

Para una lista de documentación del repositorio, consulta [`docs/project-status.md`](./docs/project-status.md), [`docs/architecture.md`](./docs/architecture.md), [`docs/adr/README.md`](./docs/adr/README.md) y [`docs/specs/README.md`](./docs/specs/README.md). `AGENTS.md` contiene instrucciones del entorno de desarrollo, no documentación funcional del producto.
