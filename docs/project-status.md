# Estado del proyecto

## Resumen

Última revisión: 2026-10-02. Cracks-Bot está desplegado en Producción. El usuario confirmó en Academia Piloto A acceso web del owner, creación de grupos y atletas, asistencia registrada por el dueño, y suspensión, archivo y reactivación de la academia. También confirmó que Telegram bloquea las acciones operativas durante suspensión/archivo y recupera el acceso al reactivar. Academia Piloto A es un tenant productivo, no un entorno técnico de QA. El entrenador no usa la aplicación, el bot ni el roster; la asistencia la registra el owner/admin.

El 2026-09-27 se verificó en Producción un voucher de Usuario Prueba B: Gemini 3.5 y 3.6 coincidieron, el recibo quedó `verified` y el cargo de S/ 180 quedó pagado. El voucher anterior de Usuario Prueba sigue en revisión manual y no se ha reprocesado. La retención de imágenes es de 45 días; falta observar la primera ejecución programada. El Registro de eventos conserva `metadata.changes` y presenta las horas en `America/Lima`.

La migración `0010_enrollment_family_lifecycle` está aplicada en Neon de QA y Producción. Las verificaciones reportadas para la implementación de matrículas y acceso familiar fueron: lint, 43/43 pruebas unitarias, 2/2 pruebas de integración en Neon QA con datos sintéticos revertidos, build y `git diff --check`. La revisión visual inicial de la pantalla simplificada de “Familias y atletas” fue positiva para el usuario; sus pruebas funcionales están en curso y el resultado queda pendiente de su aviso.

El código de la pantalla simplificada (`ea68ccc`) se publicó al avanzar la rama de Producción `main` a `c6b9a12`. Vercel generó automáticamente el deployment `dpl_<redacted>` con destino `production` y estado `READY`. El dominio estable es [`app.example.com`](https://app.example.com); su último health check registrado el 2026-09-28 a las 17:28 (America/Lima) respondió HTTP 200 con Neon conectado (118 ms). Los commits documentales posteriores no cambiaron el código de la aplicación.

## Revisión de auditoría de pagos, webhook y Mini App — 2026-10-02 (cambios locales)

- La conclusión SEC-01 de la auditoría era incorrecta: la validación de `initData` implementa el HMAC definido por Telegram. Se conserva el algoritmo y se añadió un vector fijo independiente para detectar regresiones. [Telegram: validar datos recibidos de la Mini App](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
- SEC-02, FIN-01, FIN-02 y FIN-04 sí correspondían a riesgos confirmados. El webhook ahora falla cerrado (`503` si falta configuración; `401` si falta o no coincide el encabezado), comparando el secreto en tiempo constante sin registrarlo. Los flujos final y manual bloquean recibo/cargo, usan incremento condicionado, evitan sobreasignar saldo, serializan reintentos y auditan montos declarado, extraído y confirmado. La revisión manual acepta pagos parciales con monto confirmado por una persona. Las fechas `YYYY-MM-DD` se mantienen como calendario y los timestamps se comparan en `America/Lima`.
- Sin migración de esquema. En Neon QA se ejecutaron las tres pruebas de integración (incluido el ciclo de matrículas existente y la nueva prueba de concurrencia), con fixtures sintéticos aislados y limpieza al terminar. Dos recibos compitieron por un cargo de S/ 100: solo se aplicó uno de S/ 70; el otro quedó sin asignación por saldo insuficiente. Dos aprobaciones concurrentes y un reintento del mismo recibo produjeron una sola asignación y una sola auditoría; el total aplicado fue S/ 25 y la metadata registró 60 declarado, 50 extraído y 25 confirmado.
- Medición exploratoria de QA: en dos ejecuciones con 1,203 recibos sintéticos, el plan de búsqueda canónica fue `Seq Scan`; PostgreSQL reportó 5.185 y 1.706 ms de ejecución, mientras que `EXPLAIN ANALYZE` tardó 205.83 y 124.42 ms de pared. Las llamadas concurrentes de `reviewPayment` midieron 1,840/3,228 ms y 1,344/1,453 ms de pared, incluyendo apertura del pool y la transacción. La variación impide tratar estas muestras como benchmark o evidencia de incumplimiento; no se cambió el pool ni se añadió un índice.
- No hubo logs de Producción coincidentes para `voucher-retention` durante las últimas 24 horas consultadas, y el handler no exponía duración. Se añadió medición anonimizada de duración total y acumulado transaccional a su log estructurado y respuesta para una ejecución futura; esto no está desplegado. La primera purga programada sigue sin verificarse. No se invocó el cron ni se borraron objetos.
- No se reprodujo ni pudo completarse el recorrido de Mini App desde el chat QA de Telegram Web: la cuenta abierta no está vinculada y no hay un botón de lanzamiento de `/portal` en ese chat. Tampoco hay un cliente móvil disponible en esta sesión. No se modificó `Content-Security-Policy`, `X-Frame-Options` ni otro header. La hipótesis UI-01 queda abierta hasta probar un usuario de QA vinculado en Telegram Web y móvil.
- Verificación final: `pnpm lint` aprobado; `pnpm test:unit` 48/48; `pnpm test:integration` 3/3 en Neon QA con comprobación de limpieza; `pnpm build` aprobado con TypeScript y 30 rutas; `git diff --check` aprobado. `vercel env ls production` confirmó que `TELEGRAM_WEBHOOK_SECRET` aparece configurada en Production; solo se consultó el nombre y no se leyó ni mostró su valor.
- Estado de publicación: cambios solamente locales en `main`, todavía no commit/push ni deployment de Production, de acuerdo con los límites del plan. No se alteraron datos ni configuración de Producción.

### Flujo de publicación a Producción

La única rama de release es GitHub `CCuetoC/cracks-bot` → `main`; Vercel Production sigue esa rama. Un commit aprobado que llega a `main` dispara el despliegue automático en Vercel. No se requiere un enlace de otra rama ni una publicación manual desde Vercel CLI/API. Antes del cambio se verifican pruebas y diff; después se confirma el deployment de ese commit en estado `READY`, el dominio estable y el health check. El health check no sustituye la prueba autenticada visual o funcional. Producción se actualiza tras autorización explícita del usuario para el release correspondiente; si GitHub devolviera un error, se registra el mensaje exacto y no se especula sobre una causa que no esté en la respuesta.
## Registro de eventos y hora local — release anterior (`d461753`), 2026-09-27

- La página productiva de auditoría mostró cinco filas recientes `academy.updated` para una academia. La ruta de actualización escribe `metadata.changes`; esas filas son compatibles con los cambios de estado reportados por el usuario, pero la captura/listado anterior no permitía asociar con certeza cada fila a suspensión, archivo o reactivación.
- La sección es un registro de auditoría de la plataforma, no soporte técnico ni tickets. La interfaz muestra “Registro de eventos”; se conserva `/platform/support` para no romper enlaces existentes.
- Los cambios de academia muestran el nuevo estado solo cuando `metadata.changes.status` contiene uno de los estados permitidos (`trialing`, `active`, `suspended`, `archived`). No se expone el JSON completo de metadata.
- `audit_logs.created_at` es `timestamptz`; la interfaz presenta el instante en `America/Lima` sin alterar ni reescribir timestamps guardados.
- Verificación: `pnpm lint` aprobado, `pnpm test:unit` aprobado (40/40), `pnpm test:integration` aprobado (1/1, solo lecturas en el Neon de pruebas), `pnpm build` aprobado con TypeScript y 29 páginas; build remoto de Producción `READY`.
- Vercel MCP confirmó que `app.example.com` apunta al deployment `dpl_<redacted>`, asociado al commit `d461753`.
- Post-deploy: `GET /api/health` devolvió HTTP 200 con la base conectada (747 ms); Vercel MCP no encontró errores runtime en la última hora. No se modificó la base de Producción.

## Verificación y publicación — release previa (`44ea901`), 2026-09-27

- `pnpm lint`: aprobado.
- `pnpm test:unit`: aprobado, 37/37.
- `pnpm test:integration`: aprobado, 1/1, con consultas de solo lectura en un endpoint Neon distinto del de Producción.
- `pnpm build`: aprobado; TypeScript completó y Next.js 16.3.5 generó 29 páginas.
- `git diff --check`: sin errores.
- Vercel confirmó el deployment `dpl_<redacted>` en estado `READY`, objetivo `production`, asociado a `https://app.example.com` y al commit `44ea901`.
- `GET https://app.example.com/api/health`: HTTP 200, Neon conectado, 768 ms. `GET /api/cron/voucher-retention` sin autorización: HTTP 401; no se ejecutó la purga.
- `vercel env ls production` confirmó `AI_PRIMARY_PROVIDER` y `AI_SECONDARY_PROVIDER` como Config, `GEMINI_API_KEY` y `GEMINI_SECONDARY_API_KEY` como Secret, y ambos modelos como Config limitados a Production. Solo se verificaron nombres/tipos; no se leyeron valores secretos.
- `pnpm ai:text-benchmark -- --only=gemini`: Gemini 3.5 Flash Lite y Gemini 3.6 Flash respondieron con JSON válido.
- `pnpm ai:benchmark -- --neutral 180 yape --only=gemini --redact-sensitive`: ambos adaptadores de visión respondieron correctamente y clasificaron la imagen sintética vacía como no-voucher. Esto comprueba conectividad/parseo, no OCR de un comprobante ni consenso de un pago real.
- Prueba funcional nueva en Producción (2026-09-27): el voucher de Usuario Prueba B declaró y extrajo S/ 180.00 PEN; Gemini 3.5 Flash Lite y Gemini 3.6 Flash completaron su primera pasada, el consenso fue `agreed` con confianza 0.9800 y `autoApprovalEligible=true`. El recibo quedó `verified`; se asignaron S/ 180.00 al cargo 2026-09, cuyo estado quedó `paid`. Se consultó solo metadata; no se leyó ni modificó la imagen, número de operación o registro.
- La consulta de logs runtime del deployment por las últimas 24 horas no devolvió entradas; no se pudo confirmar la primera invocación programada del cron. No se llamó manualmente al endpoint.
- No se aplicaron migraciones ni se cambió el webhook de Telegram. El usuario creó el atleta y envió el voucher mediante el flujo normal; la inspección posterior fue de solo lectura y no hubo intervención manual en el pago. La primera ejecución programada del cron sigue pendiente de observar.


## Evidencia manual reciente — academia de Contacto Piloto, Producción

La captura compartida el 2026-09-27 muestra la academia real `F. T. FUSILÓN PERÚ` en estado activa, con Contacto Piloto como propietario activo, un miembro y dos atletas. Contacto Piloto es cliente/dueño de academia, no participante de QA. Esta evidencia confirma que la academia y esos perfiles existen en Producción; no demuestra por sí sola todos los pasos de invitación, configuración, operación diaria o pagos. No usar este tenant ni sus datos reales como sandbox de pruebas.

## Evidencia manual — Academia Piloto A, Producción

El usuario confirma que administra Academia Piloto A y que allí ya probó el acceso del dueño, la creación de grupos/atletas y el registro de asistencia. Esto cuenta como aceptación manual del flujo operativo reportado, no como ejecución en sandbox: Academia Piloto A está en Producción y no existe aislamiento de base de datos respecto de otros tenants de ese deployment. No crear un usuario entrenador para completar un journey: por decisión de producto, el entrenador no usa la aplicación y el owner/admin registra la asistencia.

## Estado por fase

| Fase | Estado | Evidencia | Pendiente operativo |
| --- | --- | --- | --- |
| 0. Baseline y seguridad de cambios | Implementada | rama de Producción `main`, migraciones 0000–0010, GitHub → Vercel automático verificado, smoke de integración en Neon QA | repetir smoke tras cambios de esquema |
| 1. Identidad, tenant y onboarding | Acceso de owner probado manualmente en Producción; aceptación automatizada parcial | Owner activo en Academia Piloto A y propietario activo en la academia de Contacto Piloto | no repetir el login como si fuera pendiente; validar cross-tenant y la lectura de soporte por separado |
| 2. Dashboard real | Flujo base probado manualmente en Academia Piloto A, Producción | El usuario confirmó grupos, atletas y operación desde la cuenta owner | no hay un pendiente funcional reportado para este recorrido |
| 3. Horarios, sesiones, asistencia y portal | Asistencia del owner probada manualmente en Academia Piloto A | El dueño registra la asistencia; guardas de `coach` desplegadas y la política de roles está cubierta por tests unitarios | no existe journey de entrenador; si se amplía QA automatizada, cubrir idempotencia y aislamiento de recursos |
| 4. Vouchers y conciliación | Happy path Telegram + Gemini probado en Producción | Usuario Prueba B: consenso Gemini 3.5/3.6, S/ 180 aplicado al cargo 2026-09 y cargo pagado; existe además un voucher anterior en revisión manual | certificar por separado la acción final de revisión manual si se necesita; no alterar el recibo pendiente de Usuario Prueba |
| 5. Seguridad y piloto | Bloqueo y restauración de Telegram probados manualmente; validación parcial | usuario probó suspensión/archivo/reactivación y mensajes de Telegram en Academia Piloto A; Registro de eventos productivo indica estado y hora Lima | comprobar dashboard/APIs e aislamiento cross-tenant sin repetir mutaciones en Academia Piloto A; observar primera purga programada |
| 6. Matrículas y acceso de familias | Desplegado en Producción; pruebas automatizadas aprobadas; aceptación manual en curso | migración 0010 aplicada en QA y Producción; lint, 43/43 unitarias, 2/2 integración QA, build y diff-check aprobados | esperar el resultado de las pruebas funcionales de la nueva pantalla que realiza el usuario |

## Corte de permisos y retención — Producción, 2026-09-26 (histórico)

- `coach` no accede al dashboard, APIs de academia, invitaciones de personal ni menú/funciones del bot. El valor del enum se conserva por compatibilidad y las membresías históricas quedan denegadas. La decisión de producto se reafirmó el 2026-09-27: no se creará una cuenta/journey de entrenador; owner/admin toma asistencia.
- `suspended` y `archived` quedan bloqueadas por el contexto web, el guard común de APIs y las consultas/flujo de pagos de Telegram. `/platform` puede seguir reactivando el tenant.
- Al cierre de ese corte (2026-09-26), Gemini 3.5 Flash Lite estaba aprobado como primario y Gemini 3.6 Flash como secundario; los nombres de modelo estaban configurados, pero faltaban en Vercel `GEMINI_API_KEY` y `GEMINI_SECONDARY_API_KEY` (ni aliases compatibles). La configuración de Production se completó el 2026-09-27; ver la evidencia vigente al inicio de este documento.
- La ruta `/api/cron/voucher-retention` ejecuta una vez al día la retención de imágenes de vouchers mayores de 45 días; elimina el binario y su referencia, pero conserva el recibo y la auditoría. `CRON_SECRET` se añadió como secreto limitado a Production antes del deployment. No se invocó el cron con credenciales ni se eliminó ningún objeto.
- La configuración usa `0 9 * * *` (09:00 UTC). En el plan Hobby Vercel puede invocarla dentro de la hora siguiente; en Lima corresponde aproximadamente a las 04:00–04:59. La primera ejecución programada aún no se ha observado.
- El deployment `dpl_<redacted>` quedó `READY` y aliasó `https://app.example.com`. Build remoto: Next.js 16.3.5, TypeScript y 29 páginas estáticas. Health smoke de producción: base conectada. Un GET sin autorización a la ruta cron respondió `401 No autorizado`, confirmando que el handler está protegido y sin ejecutar la tarea.

## Último corte de Producción — 2026-09-25

- Vercel reportó `READY` en `app.example.com`, commit `21a34d6`; deployment `dpl_<redacted>`.
- La pantalla `/login` quedó con tarjetas del mismo tamaño, botones alineados y menos espacio vertical antes de los botones. El usuario confirmó que le gustó el resultado.
- Open Graph usa `public/brand/cracks-bot-og.jpg`; el usuario confirmó que la tarjeta de enlace de WhatsApp aparece al compartir el enlace de acceso `/login`. WhatsApp/Meta puede conservar tarjetas anteriores en caché; no se afirma que cualquier ruta o enlace ya compartido se actualice de inmediato.
- Prueba manual reportada por el usuario en Producción: acceso Google de academia, creación de grupo y dos atletas, y marcas de asistencia. Es evidencia de un flujo puntual, no aprobación de toda la suite E2E.
- Un voucher enviado desde Telegram sí se persistió y apareció en la cola de comprobantes; el bot y la UI indicaron que la validación automática no estaba disponible y que quedaba revisión manual. No se verificaron consenso ni autoaplicación.
- No se hizo una migración de base de datos ni se alteraron variables de entorno en este corte.

## Corte de mejoras UX Writing — 2026-09-20 (histórico)

Implementado y desplegado en Producción, sin migración:

- `lib/ui/copy.ts` centraliza estados de academia, suscripción, comprobante, cargo, sesión, membresía, roles, pluralización y mensajes comunes.
- El dashboard calcula un checklist progresivo desde datos existentes; no se crea una tabla de onboarding.
- Horarios permite crear, editar y activar/desactivar grupos mediante las rutas existentes.
- Familias permite registrar atleta + matrícula + cargo actual en una transacción, buscar, exportar CSV y generar invitaciones Telegram por atleta.
- El portal usa saldo real del cargo, muestra el grupo real, traduce estados y explica el acceso fuera de Telegram.
- Pagos muestra el consenso como extracción asistida, elimina `window.prompt`, exige confirmación para aplicar y motivo para rechazar.
- Se añadieron navegación móvil de plataforma, skip links, estados ARIA, foco visible y `prefers-reduced-motion`.
- Se creó [SPEC-0005](./specs/0005-academy-activation-and-ux-copy.md) y se alinearon las specs 0001–0004.

En ese corte no estaban validados los journeys autenticados, teclado/lector de pantalla ni voucher real. Las pruebas puntuales posteriores descritas arriba no sustituyen los journeys E2E restantes; el piloto sigue abierto.

## Implementado

- Modelo B2B2C multitenant con identidad global, membresías por academia, roles de plataforma y perfiles de guardian/athlete adulto.
- Neon Auth como autenticación web; Telegram `initData` firmado como autenticación del usuario final.
- Dashboard de academia y control plane sin métricas ficticias en producción.
- Seed reproducible e idempotente para academia, owner, grupo, atletas, matrículas, cargos e invitaciones.
- Flujo B2B2C de acceso: `/login` es el enlace administrativo para academias; Telegram/deep links son el canal de guardianes y atletas. El control plane devuelve `ownerLoginUrl` al crear una academia.
- Invitaciones web y deep links Telegram; guardianes con varios hijos y atletas adultos con perfil propio.
- Reglas semanales, excepciones de feriado/reprogramación, sesiones concretas, roster y asistencia idempotente.
- Gestión de tenants en `/platform/academies`: creación, edición de identidad/contacto, activar, suspender, archivar y reactivar; archivar es reversible y no hay borrado físico.
- Guards desplegados para denegar `coach` y bloquear operación de academias suspendidas/archivadas; falta terminar su validación autenticada de extremo a extremo.
- Portal Telegram con clases, asistencia, cargos, pagos y selección de academia/perfil.
- Upload de vouchers desde Telegram y Mini App; el binario se guarda en Object Storage privado y PostgreSQL conserva metadata.
- Cron diario de Producción para retener imágenes de vouchers 45 días y conservar metadatos financieros; `CRON_SECRET` está configurado solo en Production. La primera ejecución programada aún está pendiente de observar.
- Los proveedores solo extraen señales; el servidor decide. La autoaplicación exige consenso en campos críticos, voucher válido, monto exacto, fecha plausible, operación única, confianza alta y un único cargo compatible. El benchmark del repositorio compara Gemini 3.5, Gemini 3.6, Groq/Qwen y OpenRouter/Muse Spark sin modificar pagos; la disponibilidad de Producción no está confirmada.
- Revisión manual para `academy_owner`, `academy_admin` y `finance`, con asignación de cargo, auditoría y transacción atómica.
- Protección básica contra replay de escrituras, rate limiting por instancia, headers de seguridad y logs sin secretos ni imágenes.
- ADRs con restricciones originales y `Review Trigger`; specs SDD actualizadas.
- En ese corte, el código desplegado correspondía al commit `e722b53` y al deployment `dpl_<redacted>`; la sección es histórica y fue superada por el release de matrículas descrito arriba.


### Smoke test de proveedores (2026-09-16, histórico)

Se ejecutó `pnpm ai:benchmark -- --neutral 180 yape` con una imagen sintética 2×2, sin datos personales. Esa corrida histórica cubrió seis ranuras y Nemotron se evaluó como séptima configuración aislada. El benchmark estándar actual fue reducido a cuatro configuraciones activas: Gemini 3.5, Gemini 3.6, Groq/Qwen 3.8 y OpenRouter/Muse Spark.

| Candidato | Funciona técnicamente | Funciona para nuestros propósitos | Restricciones actuales | Última evidencia |
| --- | --- | --- | --- | --- |
| Gemini 3.5 | Sí | Sí, primario en esa evaluación | Cuota del proyecto; faltaba voucher real en ese corte | JSON válido y rechazo correcto de imagen no-voucher |
| Gemini 3.8 | Parcial | No seleccionado actualmente | `503` en la prueba aislada más reciente | Respondió en una ejecución anterior |
| Groq/Qwen 3.8 | Sí | Sí, candidato OCR | Visión anterior `503`; falta repetir | Texto OK; catálogo autentica modelo |
| Mistral Small 2603 | Sí | Sí, condicionado a cuota | Texto y visión `429` | Catálogo autentica modelo |
| OrcaRouter/GLM 5.3 Flash Free | Sí | Sí, condicionado a cuota gratuita | Texto y visión `429 free_rate_limited` | Catálogo autentica modelo |
| NVIDIA Llama 3.2 11B Vision | Sí | Condicional; falta voucher real | Primera salida variable; no autoaplicar todavía | Texto y visión sintética `200` con JSON válido en la repetición |

Este resultado sintético verifica configuración y transporte, no la exactitud del OCR. La comparación con el voucher real se ejecutó en una corrida separada y se resume abajo.

### Prueba aislada NVIDIA Nemotron (2026-09-16)

Se evaluó temporalmente `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`, el
candidato multimodal más reciente observado en el catálogo NVIDIA. La prueba
textual y la de visión sintética devolvieron `HTTP 200` con JSON válido. Sobre
el voucher real, sin embargo, agotó el timeout controlado sin entregar
resultado. La configuración local se restauró después a
`meta/llama-3.2-11b-vision-instruct`.

### Comparación con voucher real (2026-09-16)

Se envió el mismo `Voucher Yape.jpg`, con monto declarado de 180 PEN, a los
siete modelos que estaban en evaluación en esa corrida histórica. La tabla resume únicamente el resultado operativo
y no incluye nombres, celulares ni números de operación.

| Modelo | Resultado real | Monto/moneda | Confianza | Estado |
| --- | --- | --- | --- | --- |
| Gemini 3.5 Flash Lite | Voucher válido | 180 PEN | 1.00 | Mejor resultado de la corrida |
| Gemini 3.6 Flash | Voucher válido | 180 PEN | 0.95 | Resultado sólido |
| Groq/Qwen 3.8 | Voucher válido | 180 PEN | 0.95 | Candidato viable |
| Mistral Small 2603 | Sin resultado | — | — | `HTTP 429` |
| GLM 5.3 Flash Free | Sin resultado | — | — | `HTTP 429` |
| NVIDIA Llama 3.2 11B Vision | Falso negativo | 180 PEN | 0.75 | Leyó campos, pero `isVoucher:false` |
| NVIDIA Nemotron 3 Nano Omni 30B | Sin resultado | — | — | Timeout |

La investigación técnica y las acciones manuales por proveedor están en [`docs/ai-provider-research.md`](./ai-provider-research.md). El benchmark no modifica pagos, cargos ni estados financieros.

### Reprueba de la shortlist con voucher real (2026-09-16)

Se ejecutó una nueva corrida sobre `Voucher Yape.jpg`, con monto declarado de
180 PEN y medio Yape. Los resultados se registraron de forma redactada, sin
nombres, teléfonos ni números de operación.

| Modelo | Resultado | Confianza | Lectura operativa |
| --- | --- | --- | --- |
| Gemini 3.5 Flash Lite | Voucher válido, monto y fecha correctos | 1.00 | Primario sólido |
| Gemini 3.6 Flash | Voucher válido, monto y fecha correctos | 0.98 | Secundario sólido |
| Qwen 3.8 27B vía Groq | Voucher válido, monto y fecha correctos | 0.95 | Candidato viable |
| Meta Muse Spark 1.3 vía OpenRouter | Voucher válido, monto y fecha correctos | 0.97 | Candidato viable; requiere reasoning y es de pago |
| Nemotron 3 Nano Omni vía NVIDIA | Voucher válido, monto y fecha correctos | 0.95 | Candidato viable; requiere timeout/capacidad controlados |

Los cinco superaron esta muestra. El resultado no reemplaza la regla de
consenso: la autoaprobación continúa exigiendo coincidencia de dos proveedores
en los campos críticos y validación de duplicidad en el servidor.

### Reprueba con voucher Plin (2026-09-16)

Se ejecutó `Voucher Plin.jpeg`, con monto declarado de 40 PEN y medio Plin.
Los resultados se registraron de forma redactada, sin nombre, teléfono ni
código de operación.

| Modelo | Resultado | Confianza | Lectura operativa |
| --- | --- | ---: | --- |
| Gemini 3.5 Flash Lite | Voucher válido, monto y fecha correctos | 1.00 | Apto para esta muestra |
| Gemini 3.6 Flash | Voucher válido, monto y fecha correctos | 1.00 | Apto para esta muestra |
| Qwen 3.8 27B vía Groq | Voucher válido, monto y fecha correctos | 0.95 | Apto para esta muestra |
| Meta Muse Spark 1.3 vía OpenRouter | Voucher válido, monto y fecha correctos | 0.95 | Apto para esta muestra |
| Nemotron 3 Nano Omni vía NVIDIA | Falso negativo; leyó los campos críticos | 0.96 | No autoaplicar hasta corregir clasificación |

Los otros cuatro candidatos validaron ambos vouchers. Nemotron continúa en la
shortlist como candidato técnico, pero su clasificación `isVoucher` no es
consistente entre Yape y Plin.

### Shortlist evaluada de modelos (2026-09-16; evidencia histórica)

La shortlist evaluada contenía cuatro configuraciones: Gemini 3.5, Gemini 3.6,
Qwen vía Groq y Muse Spark vía OpenRouter. Esos modelos superaron las dos
muestras históricas de vouchers y aparecen en runtime/benchmark; eso no confirma
que los cuatro estén activos en Producción. La prueba manual de 2026-09-25
reportó que la validación automática no estaba disponible. El consenso previsto
Gemini 3.5 + Gemini 3.6 necesita credenciales/selección configuradas por ambiente.

Los resultados de Mistral, GLM/OrcaRouter, Llama Vision y Nemotron se conservan
en las secciones históricas y en [`docs/ai-provider-research.md`](./ai-provider-research.md)
como evidencia de la decisión, pero sus adaptadores, variables y pruebas fueron
retirados del código activo.

### Diagnóstico de disponibilidad de modelos (2026-09-16)

- **Mistral:** la solicitud textual aislada devuelve `429/code 1300`; es un
  límite de organización, modelo o tier. Hay que revisar la Studio API key y
  los límites antes de repetir el voucher.
- **GLM en OrcaRouter:** la respuesta `free_rate_limited` indica que este
  workspace no tiene habilitado el free tier; requiere GitHub elegible del
  owner o créditos para acceso pagado.
- **NVIDIA Llama:** el transporte funciona, pero el voucher real produjo un
  falso negativo (`isVoucher=false`) pese a extraer campos; no se puede usar
  para autoaprobación todavía.
- **NVIDIA Nemotron:** la prueba Yape devolvió voucher válido, pero en Plin
  leyó monto, fecha y operación y devolvió `isVoucher=false` con confianza
  0.96. No es consistente para autoaprobación; requiere ajustar prompt y
  clasificación, además de conservar timeout y capacidad controlados.
- **Retest con payload oficial NVIDIA:** el primer intento respondió `503
  ResourceExhausted` porque el límite de workers estaba ocupado (`16/16`). Dos
  reintentos seriales posteriores con presupuesto reducido devolvieron `200` y
  describieron correctamente la imagen pública. Era saturación temporal del
  pool, no una cuota fija de dieciséis solicitudes por minuto.
- **NVIDIA/OpenRouter Nemotron 3 Ultra:** ambas variables apuntan al mismo
  modelo text-only con sufijo `:free`. NVIDIA directo devolvió `404`, OpenRouter
  devolvió `404` del upstream para texto y confirmó que no tiene endpoint de
  imagen; no es candidato para vouchers.
- **OpenRouter Meta Muse Spark 1.3:** después de confirmar la edad 18+, texto,
  imagen sintética y los dos vouchers reales devolvieron `200` con JSON válido.
  Requiere razonamiento; funciona con `effort=low`, `exclude=true` y un
  presupuesto de salida mayor. Obtuvo confianza 0.97 en Yape y 0.95 en Plin.

La búsqueda de reportes recientes y los pasos de retest están documentados en
[`docs/ai-provider-research.md`](./ai-provider-research.md). No se cambiaron
modelos de producción ni se habilitó acceso pagado automáticamente.

### Prueba textual aislada (2026-09-16)

Se ejecutó `pnpm ai:text-benchmark` sin imágenes para distinguir autenticación/transporte de problemas de visión. La prueba usó el entorno local actual y no modifica pagos, cargos ni estados financieros.

| Candidato | Resultado textual | Lectura operativa |
| --- | --- | --- |
| Gemini 3.5 | OK, JSON válido | Key, modelo y transporte operativos |
| Gemini 3.8 | `503` | Indisponibilidad temporal; no es un fallo de imagen |
| Groq/Qwen 3.8 | OK, JSON válido | Key, modelo y transporte operativos |
| Mistral Small 2603 | `429` | Límite de cuenta/organización |
| OrcaRouter `orcarouter/auto` | `402` | La ruta automática requiere saldo/créditos |
| OrcaRouter `z-ai/glm-5.3-flash-free` | `429` | Ruta gratuita temporalmente limitada |
| NVIDIA `meta/llama-3.2-11b-vision-instruct` | `200`, JSON válido | Key, modelo, transporte y JSON mode operativos |

La clave de OrcaRouter que había sido expuesta en una captura fue rotada antes de esta prueba. Los diagnósticos son sanitizados y no contienen valores de claves.

Se hizo además un barrido temporal de Gemini usando la misma credencial secundaria y el mismo runner: `gemini-3.5-flash-lite` y `gemini-3.6-flash` respondieron con JSON válido; `gemini-3.7-flash` y `gemini-3.8-flash` devolvieron `503`. Los modelos se pasaron como overrides de CLI, sin cambiar `.env.local`, Vercel ni producción. Esto descarta un fallo general del script; el problema queda acotado a la disponibilidad/capacidad de las variantes 3.7 y 3.8.


## Pendientes reales y journeys de aceptación

Las pruebas manuales reportadas en Academia Piloto A y el voucher exitoso de Usuario Prueba B se ejecutaron en Producción; no se deben volver a describir como no realizados ni como pruebas de sandbox. Tampoco se necesita probar un flujo del entrenador: no es usuario del producto. Lo que queda por confirmar:

1. **Aislamiento cross-tenant y soporte read-only:** comprobar con dos identidades/tenants controlados que los IDs de una academia no permiten leer ni mutar recursos de otra y que `platform_support` no puede cambiar datos. Todavía no hay evidencia de ese intento negativo.
2. **Ciclo de vida suspendida/archivada:** el usuario confirmó en Producción que Telegram bloqueó “Registrar pago”, “Mis hijos” y “Mis clases” con Academia Piloto A suspendida y archivada, mostró los mensajes correspondientes y recuperó el acceso al reactivarla. No repetir esas mutaciones en Academia Piloto A. Falta comprobar dashboard/APIs y aislamiento cross-tenant con datos sintéticos o un entorno aislado.
3. **Revisión manual de pagos:** el ingreso a la cola está demostrado, pero no se registra una acción final de asignar/aprobar/rechazar ni la verificación del archivo con URL firmada. No modificar el voucher real de Usuario Prueba para completar esta prueba.
4. **Retención de 45 días:** observar y revisar la primera ejecución diaria programada. No invocar manualmente el endpoint con el secreto. Cada corrida procesa hasta 100 imágenes; lotes mayores continúan en corridas posteriores.
5. **Automatización E2E:** no existe runner E2E ni base de aplicación aislada. Es una mejora futura de repetibilidad, no un requisito para la publicación actual. Si se implementa, debe usar identidades y datos sintéticos con una base aislada.

### Cobertura manual confirmada

- Owner de Academia Piloto A inicia sesión en Producción, crea grupos/atletas y registra asistencia. El owner/admin es quien pasa lista.
- El usuario recorrió en Producción de Academia Piloto A los cambios de estado: suspensión, archivo y reactivación. La vista de auditoría tiene cinco entradas `academy.updated` recientes para una misma academia; como no muestra la metadata de cambios, no se atribuye cada fila a un estado específico.
- Se envió desde Telegram un voucher nuevo de Usuario Prueba B; Gemini 3.5/3.6 coincidieron y el pago quedó aplicado automáticamente.
- El flujo de invitación tiene un propietario activo en la academia de Contacto Piloto; esa academia es de un cliente y no debe usarse para nuevas pruebas.
- No hay evidencia aquí de un journey completo de atleta adulto, de la denegación/restauración en dashboard y APIs, de la lectura cross-tenant negativa ni de una decisión manual final de pagos; Telegram sí quedó confirmado. Estos puntos se mantienen como pendientes solo si forman parte del alcance de salida acordado.

### Siguiente paso recomendado

La comprobación visual inicial de “Familias y atletas” ya ocurrió en Producción y el usuario está recorriendo las acciones funcionales; esperar su reporte antes de declarar aceptación. Los pendientes técnicos restantes son el aislamiento cross-tenant y soporte read-only, la acción final de revisión manual de pagos si se decide certificarla, y observar la primera ejecución programada de retención. No usar datos de clientes en pruebas automatizadas.

## Documentación de referencia

- [`DESIGN.md`](../DESIGN.md): sistema visual y guardrails de UI.
- [`docs/architecture.md`](./architecture.md): arquitectura, límites y seguridad.
- [`docs/adr/`](./adr/README.md): decisiones estables y review triggers.
- [`docs/specs/`](./specs/README.md): contratos de comportamiento y criterios de aceptación.
- [`tests/integration/README.md`](../tests/integration/README.md) y [`tests/e2e/README.md`](../tests/e2e/README.md): preparación y evidencia para la validación externa previa al piloto.
- [`README.md`](../README.md): arranque, variables, rutas y operación.
- [`docs/ai-provider-research.md`](./ai-provider-research.md): investigación, matriz de modelos y habilitación manual.
