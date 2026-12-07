# SPEC-0001: Vinculación Telegram y portal familiar

- Estado: Denegación/restauración y mensajes de causa específica comprobados manualmente en Telegram de Producción; automatización E2E no configurada
- Responsable: Equipo Cracks-Bot
- Última actualización: 2026-09-28
- Relacionada con: ADR-0002, ADR-0004, ADR-0007

## Objetivo

Permitir que un apoderado o atleta adulto use el bot y la Mini App sin un formulario de login, manteniendo el tenant y los perfiles autorizados determinados por la invitación y la base de datos.

## Actores y precondiciones

- Actor: apoderado, atleta adulto o administrador que genera la invitación.
- Autenticación: Telegram para el usuario final; sesión web para el administrador.
- Datos previos: academia activa, perfil de guardian/athlete y, cuando corresponda, invitación pendiente.
- Infraestructura: webhook HTTPS configurado y `TELEGRAM_BOT_TOKEN` y `TELEGRAM_WEBHOOK_SECRET` disponibles.

## Flujo principal

1. El administrador genera un deep link asociado a una academia y, opcionalmente, a un atleta adulto o hijo.
2. El usuario abre el enlace en Telegram.
3. El bot valida la invitación, crea o actualiza la identidad global y registra `telegram_bindings`.
4. El bot muestra el menú visual.
5. Al pulsar `Abrir portal`, Telegram carga `/portal` en un WebView.
6. El portal envía `initData` a `/api/telegram/portal`.
7. El servidor valida la firma, resuelve el usuario y devuelve solo academias, hijos/perfil, clases y estado permitidos.

## Requisitos funcionales

- `FR-0001` El menú visual DEBE ser la interfaz principal para usuarios vinculados; los slash commands son fallback.
- `FR-0002` El usuario sin vínculo DEBE recibir únicamente una instrucción para solicitar invitación: no menú inline ni acceso directo a la Mini App.
- `FR-0003` Un guardian DEBE poder seleccionar entre varios hijos previamente vinculados.
- `FR-0004` Un athlete adulto DEBE ver y operar sobre su propio perfil sin requerir `guardian_profile`.
- `FR-0005` El portal DEBE mostrar un estado vacío cuando el usuario esté autenticado pero no tenga academia o perfil vinculados.
- `FR-0006` El portal DEBE funcionar únicamente cuando se abre desde Telegram en producción.
- `FR-0007` Si existe un vínculo activo, pero la academia está `suspended` o `archived`, `/start`, `/menu`, los botones antiguos y los pasos de pago DEBEN explicar ese estado sin presentar al usuario como nunca vinculado.
- `FR-0008` Si la membresía individual está `suspended` o `revoked`, o el vínculo Telegram está desactivado, el bot DEBE comunicar que el acceso individual ya no está activo y dirigir al usuario a la administración de la academia.

## Seguridad e invariantes

- `SEC-0001` El servidor DEBE validar criptográficamente `initData` antes de consultar el snapshot.
- `SEC-0002` El cliente NO DEBE poder elegir libremente el `academyId` o `athleteId` que se consulta.
- `SEC-0003` Un error de autenticación NO DEBE mostrar datos demo en producción.
- `SEC-0004` El vínculo de Telegram DEBE estar acotado a una academia y a la membresía correspondiente.
- `SEC-0005` Las escrituras iniciadas desde la Mini App DEBEN usar un `initData` de antigüedad corta y rechazar replay del mismo evento/archivo durante su ventana.
- `SEC-0006` Los mensajes de acceso DEBEN reflejar el estado sin revelar causas de facturación, y nunca conceder acceso por el solo hecho de que exista un vínculo histórico.
- `SEC-0007` El webhook DEBE fallar cerrado: si `TELEGRAM_WEBHOOK_SECRET` no está configurado, responde `503`; si falta o no coincide el encabezado `x-telegram-bot-api-secret-token`, responde `401`. La comparación se hace en tiempo constante y el secreto nunca se registra.

## Criterios de aceptación

### Escenario: usuario vinculado con un hijo

- Dado un guardian vinculado a una academia y a un hijo
- Cuando abre el portal desde `Abrir portal`
- Entonces ve su nombre, la academia, el hijo y solo sus clases/estado de cuenta.

### Escenario: usuario vinculado con varios hijos

- Dado un guardian con dos o más vínculos activos
- Cuando abre el portal
- Entonces puede cambiar de hijo y cada consulta queda limitada al perfil seleccionado.

### Escenario: atleta adulto

- Dado un usuario con rol `athlete` y un perfil adulto propio
- Cuando abre el portal
- Entonces ve “Mi perfil” y no se le solicita seleccionar un apoderado.

### Escenario: usuario sin vínculo

- Dado un Telegram no vinculado
- Cuando ejecuta `/start` o `/menu`, o pulsa un botón antiguo del bot
- Entonces recibe únicamente una instrucción de invitación, no ve un menú inline ni abre la Mini App y no obtiene datos ficticios ni de otra academia.
- El botón persistente del chat no debe abrir la Mini App mientras no tenga acceso; se conserva el menú de comandos estándar de Telegram.

### Escenario: academia suspendida o archivada

- Dado un vínculo Telegram activo y una membresía activa en una academia `suspended` o `archived`
- Cuando el usuario usa `/start`, `/menu`, pulsa un botón anterior o continúa un flujo de pago iniciado antes del cambio de estado
- Entonces el servidor deniega la operación, no muestra datos ni un teclado operativo y explica que el acceso está temporalmente suspendido o ya no está disponible; no afirma que el usuario nunca estuvo vinculado ni revela si hubo deuda.
- Al reactivar la academia, se recupera el acceso existente sin volver a invitar al usuario.

### Escenario: membresía o vínculo Telegram individual desactivado

- Dado un Telegram que estuvo vinculado y cuya membresía individual fue suspendida/revocada o cuyo vínculo Telegram fue desactivado
- Cuando ejecuta `/start` o `/menu` o pulsa un botón antiguo
- Entonces el bot informa que su vinculación o acceso individual ya no está activo y le indica contactar a la administración; no lo presenta como si nunca hubiera estado vinculado.

### Escenario: `initData` inválido

- Dado un payload expirado, alterado o abierto fuera de Telegram
- Cuando se llama `/api/telegram/portal`
- Entonces la API responde `401` y el portal muestra un mensaje de reabrirlo desde el bot.

### Escenario: webhook protegido

- Dado que falta `TELEGRAM_WEBHOOK_SECRET`
- Cuando Telegram u otro cliente envía un `POST` al webhook
- Entonces el servidor responde `503` y no procesa la actualización.
- Dado que el secreto sí está configurado
- Cuando el encabezado está ausente o no coincide
- Entonces responde `401`; solo el encabezado correcto permite procesar la actualización.

## Contratos y persistencia

- API: `POST /api/telegram/portal`, `POST /api/payments/verify`.
- Bot: `POST /api/telegram/webhook`.
- El webhook requiere `TELEGRAM_WEBHOOK_SECRET` en cada entorno activo; la ausencia de configuración es un error operativo, no una modalidad permisiva.
- Entidades: `users`, `academies`, `academy_memberships`, `guardian_profiles`, `guardian_athletes`, `telegram_bindings`, `telegram_flow_sessions`.
- El flujo conversacional debe poder reanudarse desde Neon; no depende de memoria de la función.

## Pendientes

- Probar el journey con una invitación real y un guardian con dos hijos.
- Si se implementan pruebas end-to-end, usar invitaciones, perfiles y tenants sintéticos aislados.
- Sustituir el guard de replay best-effort por un mecanismo compartido si el volumen lo requiere.
- Tras cambios futuros del bot, probar `/start`, `/menu` y callbacks antiguos con el bot QA. Un health check HTTP no confirma que Telegram esté entregando actualizaciones al webhook.

## Alineación UX Writing 2026-09-20

- El portal visible se presenta como “Portal de familias y atletas”; guardianes ven “Perfiles vinculados” y atletas adultos ven “Tu portal deportivo”.
- Las sesiones muestran “Programada”, “Completada”, “Cancelada” o “Reprogramada”; una sesión cancelada no se presenta como próxima.
- Cuando se abre fuera de Telegram se explica cómo reabrir el bot y se ofrece volver al acceso web.
- Las pestañas, selector de perfiles y mensajes de error anuncian su estado mediante atributos semánticos y regiones vivas.
