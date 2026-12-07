# SPEC-0002: Acceso web, roles y aislamiento multitenant

- Estado: Acceso de owner/admin probado manualmente en Producción; guards de `coach` y tenant desplegados. Cross-tenant y soporte read-only pendientes de evidencia controlada
- Responsable: Equipo Cracks-Bot
- Última actualización: 2026-09-27
- Relacionada con: ADR-0001, ADR-0002, ADR-0003, ADR-0009

## Objetivo

Dar acceso web a dueños y personal de academia, y un control plane separado al equipo de Cracks-Bot, sin permitir que una membresía de una academia autorice datos de otra.

El cliente comercial es la academia. El enlace web compartido con su dueño o administrador es `/login`; los guardianes y atletas adultos reciben una invitación de Telegram y no usan login web.

## Actores y precondiciones

- `platform_owner`, `platform_admin`, `platform_support`.
- `academy_owner`, `academy_admin`, `finance`, `viewer`; `coach` permanece como valor histórico del enum y no recibe acceso (ver SPEC-0003).
- `guardian` y `athlete` no acceden al dashboard web por defecto.
- Neon Auth debe tener Google configurado y el dominio confiable registrado.

## Requisitos funcionales

- `FR-0101` El login web DEBE usar Neon Auth y no sesiones propias de la aplicación.
- `FR-0102` La aplicación DEBE vincular la identidad Neon Auth con `users.neon_auth_user_id`.
- `FR-0103` `PLATFORM_OWNER_EMAIL` DEBE poder provisionarse como `platform_owner` en el primer acceso.
- `FR-0104` El dashboard de academia DEBE resolver una membresía activa antes de leer o escribir datos.
- `FR-0105` El control plane DEBE exigir un rol activo de `platform_members`.
- `FR-0106` El acceso web DEBE ofrecer `/login` como entrada para dueños, personal de academia y plataforma; el usuario final DEBE ser dirigido al bot de Telegram.
- `FR-0107` Una invitación de personal DEBE vincularse al correo invitado; un usuario autenticado con otra cuenta no obtiene la membresía por abrir el mismo enlace.
- `FR-0108` El enlace generado al crear una academia DEBE indicar que el owner inicie sesión con el correo registrado en la invitación.

## Seguridad e invariantes

- `SEC-0101` Un `academyId` recibido por query o body es una referencia, nunca una autorización.
- `SEC-0102` Toda mutación debe verificar actor, tenant, rol y estado activo.
- `SEC-0103` Un `platform_support` no puede ejecutar operaciones reservadas a owner/admin.
- `SEC-0104` Los datos de una academia no deben aparecer en snapshots, reportes o logs destinados a otra.
- `SEC-0105` La elección de “administración” o “Telegram” en la interfaz solo orienta el flujo; nunca puede sustituir la comprobación server-side de identidad, membresía y rol.

## Criterios de aceptación

### Escenario: dueño de academia

- Dado un usuario Neon Auth con membresía `academy_owner` activa
- Cuando inicia sesión
- Entonces puede acceder al dashboard de su academia y gestionar operaciones permitidas.

### Escenario: usuario con dos academias

- Dado un usuario con memberships activas en dos tenants
- Cuando cambia de contexto
- Entonces cada consulta usa el tenant seleccionado solo después de verificar la membership correspondiente.

### Escenario: acceso cross-tenant

- Dado un usuario autorizado solo para la academia A
- Cuando solicita un recurso de la academia B
- Entonces recibe `403` o una respuesta equivalente sin filtrar datos de B.

### Escenario: usuario final

- Dado un guardian o athlete
- Cuando intenta usar `/`
- Entonces no obtiene dashboard web; debe utilizar Telegram.

### Escenario: correo distinto al invitado

- Dada una invitación web dirigida a un correo específico
- Cuando otra identidad Google abre `/login` e inicia sesión
- Entonces no acepta la invitación ni obtiene datos de esa academia; la página explica que solo cuentas invitadas/autorizadas reciben acceso.

## Contratos y persistencia

- Login: `/login` y `/api/auth/[...path]`.
- Enlace administrativo: `https://app.example.com/login` en Producción; el control plane devuelve el mismo destino como `ownerLoginUrl` al crear una academia.
- Enlace familiar: deep link de Telegram generado por la invitación (`https://t.me/<bot>?start=<token>`).
- Guards: `lib/auth/session.ts`, `lib/auth/guards.ts`, `proxy.ts`.
- Entidades: `users`, `platform_members`, `academy_memberships`, `academy_invitations`.

## Evidencia y pendientes

- El usuario confirmó el acceso owner/admin desde la academia Academia Piloto A en Producción. Academia Piloto A es un tenant productivo, no una base de QA.
- No hay journey de entrenador: no es usuario de la aplicación según la decisión de producto. Las membresías históricas `coach` permanecen denegadas.
- Falta una comprobación negativa cross-tenant con dos tenants controlados y comprobar que `platform_support` no puede mutar datos.
- Producción deniega el acceso operativo a academias `suspended` y `archived` sin revocar membresías; el comportamiento de denegación y restauración está descrito en SPEC-0006.

## Alineación UX Writing 2026-09-20

- `/login` explica con claridad que propietarios y personal entran por Google en la web, mientras apoderados y atletas entran por Telegram.
- El dashboard y el control de plataforma traducen roles, estados y “tenant” a lenguaje visible de academia/plataforma.
- El dashboard incluye un checklist progresivo calculado desde datos reales para que una academia nueva tenga un siguiente paso accionable.
- La navegación de plataforma incorpora menú móvil, enlace de salto al contenido y foco visible; la autorización continúa siendo server-side.
