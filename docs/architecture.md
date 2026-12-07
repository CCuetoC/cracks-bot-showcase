# Cracks-Bot — Arquitectura del sistema

## Propósito

Cracks-Bot es un SaaS B2B2C multitenant cuyo cliente comercial es la academia (su dueño o administrador). La plataforma coordina asistencia, horarios, mensualidades y comprobantes entre la academia, las familias/atletas y el equipo operador del SaaS. Las familias usan Telegram; la academia opera desde la web.

El producto no está limitado a fútbol. “Atleta”, “grupo”, “sesión” y “academia” son conceptos de dominio; la disciplina deportiva es una configuración del tenant.

## Superficies del producto

| Superficie | Usuarios | Autenticación | Responsabilidad |
| --- | --- | --- | --- |
| Bot de Telegram | Apoderados y atletas adultos vinculados | Identidad de Telegram + vínculo validado | Menú familiar, pagos y recepción de vouchers. El rol histórico `coach` no tiene acceso al bot. |
| Mini App `/portal` | Apoderados y atletas adultos | `initData` firmado por Telegram | Consulta de hijos/perfil, clases, estado de cuenta y carga de comprobantes |
| Dashboard `/` | Dueños y personal de academia | Neon Auth + autorización de academia | Operación diaria, asistencia, familias, cobranzas y horarios |
| Control plane `/platform` | Dueño y equipo de Cracks-Bot | Neon Auth + `platform_members` | Gestión global de tenants, soporte y configuración de la plataforma |
| API y webhook `/api` | Integraciones y UI | Validación del actor en servidor | Casos de uso HTTP, webhook grammY y persistencia |

La Mini App no vive “dentro” de Telegram como código nativo: Telegram abre un WebView que carga `/portal` desde Vercel. El mismo proyecto Next.js puede servir el portal, el dashboard y el control plane; las rutas no son un límite de seguridad, los límites reales son autenticación, autorización y aislamiento de datos.

## Arquitectura base

Se adopta un monolito modular en Next.js App Router, desplegado inicialmente como un proyecto de Vercel:

```text
Telegram Bot ── grammY webhook ─┐
Telegram Mini App ──────────────┼── Next.js Route Handlers ── casos de uso ── Neon PostgreSQL
Dashboard web ─ Neon Auth ─────┘             │
                                            ├── Consenso multimodelo (Gemini + proveedor secundario)
                                            └── Neon Object Storage privado (vouchers)
```

Responsabilidades por capa:

- `app/`: páginas, layouts y handlers HTTP.
- `components/`: presentación e interacción de las superficies web.
- `lib/telegram/`: bot, menú, validación de `initData` y flujo persistente.
- `lib/auth/`: Neon Auth, resolución del actor, roles y guards de página/API.
- `lib/ai/`: adaptadores multimodales, contrato de extracción y orquestador de consenso.
- `db/`: cliente Neon, esquema Drizzle y relaciones multitenant.
- `drizzle/`: migraciones versionadas.
- `docs/`: arquitectura, decisiones, especificaciones y estado del proyecto.

Las interfaces no deben ejecutar SQL ni llamar directamente a proveedores externos. Los Route Handlers validan la entrada, resuelven el actor y delegan en reglas/casos de uso. Las integraciones externas se mantienen detrás de adaptadores para permitir sustituciones futuras.

## Identidad, roles y autorización

### Usuarios finales

- `guardian`: consulta y opera sobre uno o varios hijos previamente vinculados.
- `athlete`: atleta adulto con perfil propio; puede operar sin `guardian_profile`.

El acceso final ocurre desde Telegram. El servidor valida el `initData` firmado con `TELEGRAM_BOT_TOKEN`; después resuelve `telegram_bindings`, la academia y los perfiles permitidos. No se confía en un `academyId`, `athleteId` o nombre enviado por el navegador.

### Personal web

- Academia: `academy_owner`, `academy_admin`, `finance`, `viewer`. `coach` permanece en el enum solo para registros históricos y no es un rol con acceso a la aplicación.
- Plataforma: `platform_owner`, `platform_admin`, `platform_support`.

El login web usa Neon Auth con Google. Neon Auth demuestra la identidad y gestiona la sesión; `platform_members`, `academy_memberships` e invitaciones deciden qué puede hacer el usuario. `guardian` y `athlete` no reciben dashboard web por defecto.

El dueño de la academia recibe un enlace de invitación web y debe iniciar sesión con el correo invitado. `/login` es la entrada estable de Producción; el dueño del SaaS usa `/platform`. Neon Auth comprueba la identidad y la sesión; los guards del servidor comprueban después la invitación, membresía, rol y tenant autorizados.

### Privacidad del entrenador

Para el piloto, el entrenador no recibe acceso a la aplicación, al bot ni al roster; el dueño o administrador registra la asistencia desde la web. El valor histórico `coach` no concede permisos. El contrato y sus criterios de aceptación están en [SPEC-0003](./specs/0003-schedules-and-attendance.md).

## Multitenancy

La base es PostgreSQL compartido en Neon con aislamiento lógico por `academy_id`:

- `users` es identidad global y no contiene un tenant fijo.
- `academies` representa los tenants B2B.
- `academy_memberships` asigna roles por academia.
- `platform_members` separa el control global del SaaS.
- Las entidades operativas llevan `academy_id` y las relaciones críticas usan claves compuestas.
- Toda consulta o mutación debe derivar el tenant del actor autenticado y verificar la membresía antes de acceder a datos.

Una persona puede pertenecer a varias academias con roles distintos. El contexto seleccionado en una interfaz es una preferencia de navegación, nunca una autorización.

## Flujos de negocio principales

### Telegram y portal

1. La academia crea una invitación.
2. El usuario abre el deep link del bot y queda vinculado al tenant y al perfil permitido.
3. El bot presenta un menú visual; los comandos slash son fallback técnico.
4. `Abrir portal` carga `/portal` dentro del WebView de Telegram.
5. `/api/telegram/portal` valida `initData` y devuelve únicamente el snapshot autorizado.
6. Si el usuario tiene varios hijos, selecciona el perfil; si es atleta adulto, opera sobre su propio perfil.

### Horarios y asistencia

1. El personal autorizado configura reglas recurrentes por grupo.
2. La plataforma genera sesiones concretas para un rango de fechas.
3. Para el piloto, el dueño o administrador de la academia registra la asistencia por sesión desde la web; el entrenador no recibe el bot ni la lista.
4. El portal consulta las sesiones permitidas para el atleta o sus hijos.

### Comprobantes

1. El usuario inicia `Registrar pago` desde el menú o desde el portal.
2. Se valida tipo, tamaño, monto declarado y método Yape/Plin.
3. Dos proveedores extraen datos visibles en paralelo; no aprueban por sí solos.
4. El sistema compara campos críticos y repite solo ante discrepancia o fallo.
5. El servidor compara monto, fecha y número de operación contra Neon.
6. Un número de operación no puede repetirse dentro de la misma academia.
7. La decisión final es `verified`, `needs_review` o rechazada, con auditoría.
8. El binario se guarda en Neon Object Storage privado y `file_assets` conserva hash, tamaño, MIME y object key; las imágenes solo se entregan mediante URLs firmadas al personal autorizado.
9. La imagen se retiene 45 días desde el envío; el cron protegido elimina el binario y su referencia `file_assets`, conservando el recibo, el cargo y la auditoría.
10. Gemini 3.5 Flash Lite está aprobado como proveedor primario y Gemini 3.6 Flash como secundario para el consenso MVP, según las pruebas registradas. La aprobación no confirma que las credenciales estén seleccionadas/disponibles en Producción ni que el consenso E2E ya haya pasado.
11. El recibo se persiste antes de la llamada remota de IA; la transacción final bloquea y vuelve a leer recibo y cargo, aplica el abono con una condición que impide superar el cargo, y guarda estado, asignación y auditoría atómicamente. La revisión manual usa el monto confirmado por una persona y permite pagos parciales. La llamada de IA nunca se mantiene dentro de una transacción SQL.

El MVP acepta vouchers porque evita comisiones y complejidad contractual de una pasarela durante la validación inicial y mantiene un flujo familiar para las familias. No se considera que el voucher sea una prueba bancaria: la IA solo extrae señales y el sistema aplica validaciones deterministas, consenso entre proveedores, bloqueo de duplicados y revisión humana para excepciones.

## Seguridad e invariantes

- No se exponen secretos con prefijo `NEXT_PUBLIC_`.
- `APP_DEMO_MODE` solo puede habilitarse fuera de producción.
- Producción no debe reemplazar una sesión Telegram inválida por datos demo.
- Toda API operativa valida autenticación, rol y tenant en servidor.
- Academias `suspended` y `archived` no pueden operar desde páginas, APIs, pagos ni Telegram; `/platform` conserva la capacidad de reactivarlas.
- Un `platform_owner` puede operar globalmente; el personal de academia no debe saltar a otro tenant.
- Los vouchers son información sensible y deben almacenarse en object storage privado con acceso temporal/autorizado.
- Los proveedores de IA son señales de extracción, no una autoridad financiera; la autoaplicación exige consenso y reglas de negocio.
- Los webhooks serverless no deben depender de memoria local para conservar el estado conversacional.
- El webhook de Telegram exige `TELEGRAM_WEBHOOK_SECRET`: devuelve `503` si falta configuración y `401` ante encabezado ausente/incorrecto; compara el valor en tiempo constante y nunca lo registra.
- Los endpoints de upload y portal tienen rate limiting best-effort por instancia; una futura capa compartida puede sustituirlo sin cambiar los contratos.
- Las escrituras desde Mini App usan `initData` con antigüedad máxima corta y un guard de replay para el mismo evento/archivo.
- La aplicación envía headers de seguridad comunes y no registra tokens, vouchers ni payloads de los proveedores de IA.
- Las aprobaciones manuales deben auditar por separado monto declarado, extraído y confirmado; repetir una revisión ya aplicada no vuelve a crear la asignación.
- En el consenso de vouchers, `YYYY-MM-DD` es una fecha calendario y se conserva literalmente; los timestamps se comparan por su fecha local `America/Lima`.

## Registro de eventos de la plataforma

- El control plane expone un registro de solo lectura en `/platform/support`, presentado en la interfaz como **Registro de eventos**. La URL se conserva por compatibilidad; no es una bandeja de soporte ni un sistema de tickets.
- `audit_logs.created_at` se persiste como `timestamptz` (instante UTC). La interfaz convierte ese instante a `America/Lima`; la zona horaria del servidor o del navegador no debe cambiar la hora mostrada.
- Los cambios de estado de academias se auditan como `academy.updated` y guardan los campos modificados en `metadata.changes`. El registro puede mostrar el estado resultante validado, pero no debe renderizar metadata arbitraria ni secretos.
- La auditoría complementa, pero no sustituye, autorización ni evidencia de que todas las superficies operativas respeten el estado del tenant.

## Despliegue y ambientes

- Desarrollo: Next.js local; `APP_DEMO_MODE=true` es opcional y `.env.local` está ignorado.
- QA automatizado: Neon QA separado, credenciales de prueba y datos sintéticos; no usar datos de clientes.
- Producción: el repositorio GitHub `CCuetoC/cracks-bot` publica desde `main`. Vercel Production está configurado para seguir `main` y despliega automáticamente cuando GitHub actualiza esa rama.
- No usar Vercel CLI/API como vía normal de release. La URL estable es `https://app.example.com`.
- Producción usa Neon Auth y Neon PostgreSQL pooled; las migraciones Drizzle se ejecutan con `DATABASE_URL_UNPOOLED` desde un entorno controlado y con autorización.
- Telegram: webhook HTTPS hacia `/api/telegram/webhook` con `TELEGRAM_WEBHOOK_SECRET`.
- Mini App: `NEXT_PUBLIC_APP_URL` debe ser HTTPS en Producción.
## Seguimiento del proyecto

Este documento mantiene la arquitectura, sus límites y las invariantes del producto. El estado de implementación, despliegues, pruebas ejecutadas y pendientes operativas se registra en [`project-status.md`](./project-status.md), para evitar duplicar datos que cambian con cada release.

## No objetivos actuales

- Microservicios o tres proyectos Vercel independientes desde el inicio.
- Login web para apoderados o atletas finales.
- Aprobación automática de pagos basada únicamente en IA.
- Base de datos separada por academia antes de que exista una necesidad operativa real.

Las decisiones que cambien estos límites deben registrarse en un ADR y las reglas verificables de cada flujo deben actualizarse en `docs/specs/`.
