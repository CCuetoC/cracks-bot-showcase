# SPEC-0006: Administración y ciclo de vida de academias

- Estado: Gestión e invitaciones, registro de eventos y mensajes Telegram por causa desplegados en Producción (`e722b53`, 2026-09-27); el usuario confirmó suspensión, archivo, reactivación y denegación/restauración de botones y mensajes en Academia Piloto A. Falta validar dashboard/APIs por separado.
- Responsable: Equipo Cracks-Bot
- Última actualización: 2026-09-27
- Relacionada con: SPEC-0002, ADR-0002, ADR-0007, ADR-0009

## Objetivo

Permitir que el equipo autorizado de Cracks-Bot registre una academia cliente, entregue acceso a su dueño, corrija sus datos generales y administre su estado sin borrar accidentalmente su historial.

## Actores y límites

- `platform_owner` y `platform_admin`: crean, editan y cambian el estado de academias.
- `platform_support`: consulta; no ejecuta cambios.
- El dueño de academia acepta su acceso mediante Neon Auth y el correo indicado en la invitación.
- Esta spec cubre datos de identidad/contacto y estado del tenant; no define facturación recurrente ni elimina registros.

## Requisitos funcionales

- `FR-0601` El owner/admin de plataforma DEBE poder crear una academia con nombre comercial, razón social, slug, correo del dueño, configuración inicial y suscripción de prueba.
- `FR-0602` El owner/admin de plataforma DEBE poder editar nombre comercial, razón social y datos de contacto; cambiar esos campos NO DEBE sustituir el slug ni la identidad del tenant.
- `FR-0603` Al crear una academia, el sistema DEBE entregar un enlace de acceso al dueño y exigir que inicie sesión con el mismo correo invitado. Si la identidad ya existe, se asigna la membresía correspondiente.
- `FR-0604` El estado `active` representa una academia habilitada para operar; reactivar una suspendida o archivada conserva sus datos e historial.
- `FR-0605` El estado `suspended` es una pausa reversible del tenant. Debe impedir operaciones de academia en páginas, APIs y canales hasta reactivarlo; no equivale a borrar datos ni cambia por sí solo el estado de suscripción.
- `FR-0606` El estado `archived` es una baja lógica reversible: conserva datos, se excluye de la operación normal y puede reactivarse. No existe borrado físico de academia en el MVP.
- `FR-0607` `academies.status` y `academy_subscriptions.status` son dimensiones distintas. Un `past_due`, `paused` o `canceled` no suspende automáticamente el tenant hasta que exista una política de facturación explícita.
- `FR-0608` Los controles de activar, suspender, archivar y editar DEBEN explicar su acción con nombre accesible, tooltip/etiqueta y confirmación para los cambios de estado.
- `FR-0609` El owner/admin de plataforma DEBE poder recuperar el enlace de una invitación pendiente del dueño y generar una invitación nueva si venció, fue revocada o debe corregirse el correo. La nueva invitación dura 14 días y revoca las invitaciones pendientes anteriores de esa academia.
- `FR-0610` Si el dueño ya tiene una membresía activa, la UI NO DEBE ofrecer generar otra invitación. Una academia suspendida o archivada NO DEBE aceptar nuevas invitaciones para su dueño.
- `FR-0611` El control plane DEBE presentar `/platform/support` como “Registro de eventos”, mostrar en hora `America/Lima` los instantes de auditoría guardados como `timestamptz` y mostrar el estado nuevo de una academia solo si es un valor conocido, sin renderizar metadata arbitraria.

## Seguridad e invariantes

- `SEC-0601` Solo `platform_owner` y `platform_admin` pueden crear o cambiar datos/estado de un tenant; `platform_support` es de solo lectura.
- `SEC-0602` Los cambios deben quedar en `audit_logs` con actor, academia y campos modificados.
- `SEC-0603` Toda ruta API de academia DEBE rechazar el acceso si el tenant está suspendido o archivado, aun si la UI no ofrece un enlace.
- `SEC-0604` Archivar no elimina datos, miembros, cargos, asistencias, comprobantes ni archivos; no se puede reutilizar el estado `archived` como sinónimo de borrado.

## Criterios de aceptación

### Crear una academia e invitar a su dueño

- Dado un `platform_owner` o `platform_admin`
- Cuando registra la academia y el correo del dueño
- Entonces se crea el tenant y la invitación web; una cuenta con otro correo no obtiene membresía al abrir el enlace.

### Recuperar o renovar la invitación del dueño

- Dada una academia sin un dueño activo y una invitación pendiente vigente
- Cuando un owner/admin pulsa el botón de invitación en la fila de la academia
- Entonces copia al portapapeles el mismo enlace vigente, sin crear otra invitación.
- Cuando el owner/admin genera una invitación nueva
- Entonces se revocan las invitaciones pendientes anteriores y se crea una invitación con vencimiento de 14 días; el nuevo enlace se copia al portapapeles.
- Si la invitación vigente no corresponde al correo de contacto actualizado, el sistema pide confirmación antes de reemplazarla.
- Si el navegador bloquea el portapapeles, se presenta el enlace para copiarlo manualmente.
- Dada una academia suspendida o archivada, o un dueño con membresía activa
- Cuando el operador abre la gestión de invitación
- Entonces no puede generar una invitación nueva.

### Editar datos generales

- Dada una academia existente
- Cuando un admin de plataforma cambia su nombre/contacto
- Entonces se muestran los datos nuevos, se conserva el slug y queda auditoría.

### Suspender y reactivar

- Dada una academia suspendida
- Cuando un miembro intenta usar dashboard, Telegram o una API operativa
- Entonces recibe una denegación sin exposición de datos ni mutación; al reactivarla recupera su acceso y conserva su historial.

### Archivar y restaurar

- Dada una academia archivada
- Cuando un miembro intenta entrar o mutar datos
- Entonces no opera; el owner/admin de plataforma puede reactivarla y sus datos siguen intactos.

### Sin borrado físico

- Dado un tenant archivado
- Cuando un operador revisa las acciones disponibles
- Entonces encuentra restauración, pero no un botón o endpoint de borrado permanente.

### Consultar el registro de eventos

- Dado un evento `academy.updated` cuya metadata contiene un estado permitido
- Cuando un operador autorizado consulta el registro de la plataforma
- Entonces ve el nuevo estado de la academia y la hora local de Perú; no ve el JSON de metadata ni valores de estado desconocidos.

## Contratos y persistencia

- UI: `/platform/academies`.
- API de plataforma: `GET|POST|PATCH /api/platform/academies`; miembros: `GET /api/platform/academies/:academyId/members`; invitación del dueño: `GET|POST /api/platform/academies/:academyId/owner-invitation`.
- Entidades: `academies`, `academy_settings`, `academy_subscriptions`, `academy_memberships`, `academy_invitations`, `audit_logs`.
- Estado inicial del código: plan `starter` y suscripción `trialing` con vencimiento de prueba de 30 días.

## Estado real de implementación

- Crear tenant, editar identidad/contacto, cambiar estados y reactivar desde `archived` están disponibles en la UI/API. El botón de la fila de academia copia directamente la invitación vigente o genera y copia una nueva si no existe o venció; al corregir el correo de contacto, pide confirmación y revoca el enlace anterior al emitir otro. La operación requiere una academia operativa sin dueño activo.
- No hay endpoint DELETE; archivar conserva datos y es reversible.
- La UI ofrece tooltips nativos (`title`), nombres accesibles y confirmación al cambiar estado.
- **Estado desplegado:** `resolveAcademyContext` excluye `suspended` y `archived`; `requireAcademyAccess` consulta el estado y deniega las APIs operativas; Telegram oculta tenants no operativos y el servicio de pagos vuelve a comprobar el estado antes de guardar. Vercel confirma que Producción está en `READY`, deployment `dpl_<redacted>`, commit `e722b53d66c573d6c315a0a57ba082247edd4da1`; el smoke `/api/health` de la release anterior reportó la base conectada.
- El cambio de mensajes de acceso por causa quedó incluido en `e722b53`; no requiere migración de base. Los estados suspendido/archivado tienen cobertura unitaria y el usuario recorrió los controles con Academia Piloto A en Producción.
- El registro de Producción mostró cinco entradas `academy.updated` recientes para la misma academia. La UI presenta solo los estados permitidos de `metadata.changes.status`, sin exponer metadata arbitraria, y formatea las horas en `America/Lima`.
- El usuario confirmó en Producción que, mientras Academia Piloto A estaba suspendida y archivada, Telegram denegó “Registrar pago”, “Mis hijos” y “Mis clases” y mostró el mensaje de acceso correspondiente; al reactivar, los botones volvieron a funcionar sin reenviar invitación.
- Academia Piloto A es una academia real de Producción, no un sandbox. No repetir cambios de estado ahí para probar esta spec; comprobar las denegaciones sin nuevas escrituras o usar una academia/base sintética aislada.
- **Brecha:** no existe sincronización automática entre falta de pago y `suspended`; la suscripción tiene su propio estado.

## Pendientes

- Verificar dashboard y APIs para academias suspendidas/archivadas mediante datos sintéticos o un entorno aislado; el usuario ya confirmó el bloqueo/restauración de Telegram en Academia Piloto A. No repetir las transiciones UI ya realizadas en Academia Piloto A.
- Confirmar la política comercial para vencimiento del trial y estados de suscripción antes de automatizar suspensiones por pago; no se implementa suspensión automática por deuda hasta tomar esa decisión.
