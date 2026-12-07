# SPEC-0004: Voucher, consenso multimodelo y revisión manual

- Estado: Happy path Telegram con consenso Gemini y autoaplicación validado en Producción el 2026-09-27; excepciones cubiertas por tests unitarios
- Responsable: Equipo Cracks-Bot
- Última actualización: 2026-10-02
- Relacionada con: ADR-0002, ADR-0004, ADR-0008, ADR-0010, ADR-0011

## Objetivo

Recibir un comprobante de Yape/Plin, extraer datos visibles con dos proveedores multimodales y dejar una recomendación auditable sin convertir la IA en autoridad financiera única. Durante el MVP se evita una pasarela para reducir comisiones y fricción, porque las familias ya conocen el flujo de yapear/plinear y reenviar el comprobante.

## Alcance económico y riesgo aceptado

El uso de vouchers es una decisión de alcance del MVP, no una afirmación de que sean más seguros que una confirmación bancaria. El riesgo residual de falsificación, duplicidad o lectura incorrecta se mitiga por capas: validación del canal y archivo, extracción de dos proveedores, comparación de campos críticos, reglas deterministas contra Neon, unicidad de operación, persistencia/auditoría transaccional y revisión humana para excepciones. Una pasarela debe reevaluarse si cambian el volumen, el costo, el modelo comercial o el nivel de garantía requerido.

## Requisitos funcionales

- `FR-0301` El sistema DEBE aceptar JPG, PNG o WEBP hasta 5 MB.
- `FR-0302` El usuario DEBE declarar monto y método de pago.
- `FR-0303` El sistema DEBE extraer, cuando sea visible, monto, fecha y número de operación.
- `FR-0304` El monto extraído DEBE compararse con el monto declarado con precisión de centavos.
- `FR-0305` Un voucher sin número de operación, con baja confianza o con datos inconsistentes DEBE quedar en `needs_review`.
- `FR-0306` La autoaplicación DEBE exigir coincidencia de los campos críticos entre el proveedor primario y el secundario.
- `FR-0307` Si los proveedores discrepan, el sistema DEBE ejecutar una segunda pasada antes de decidir `needs_review`.
- `FR-0308` Si un proveedor falla, el sistema DEBE reintentar únicamente ese proveedor una vez; si ambos fallan, DEBE conservar el recibo en `pending_review`.
- `FR-0309` Un número de operación no puede repetirse dentro de la misma academia.
- `FR-0310` La decisión final DEBE poder ser confirmada o corregida por personal autorizado.
- `FR-0311` El voucher exacto DEBE autoasignarse únicamente a un cargo vigente cuyo saldo restante coincida.
- `FR-0312` Una excepción DEBE quedar en `needs_review` y poder asignarse manualmente a un cargo.
- `FR-0313` La moneda extraída DEBE normalizarse y solo `PEN` puede habilitar la autoaplicación; moneda ausente, inválida o distinta de `PEN` DEBE quedar en `needs_review`.
- `FR-0314` El número de operación DEBE compararse en forma canónica, eliminando separadores y normalizando a mayúsculas; una operación duplicada no puede aprobarse manualmente.
- `FR-0315` Los adaptadores DEBEN usar el contrato nativo de cada proveedor para visión y JSON; los errores HTTP transitorios (`408`, `500`, `502`, `503`, `504`) PUEDEN tener un único reintento de transporte, y un `429` solo puede reintentarse una vez si trae un `Retry-After` explícito y corto.
- `FR-0316` La imagen del voucher DEBE retenerse 45 días desde `submittedAt`; luego se elimina el binario y su referencia de archivo, pero se conserva el registro financiero y la auditoría.
- `FR-0317` La aprobación manual DEBE recibir un monto confirmado por el revisor, mayor que cero y no superior al saldo vigente del cargo; se permiten pagos parciales.
- `FR-0318` Antes de decidir o aplicar un abono, el servidor DEBE bloquear y volver a leer el recibo y el cargo. El incremento del saldo DEBE usar una condición SQL que impida superar el importe del cargo.
- `FR-0319` La auditoría de una aprobación manual DEBE conservar por separado el monto declarado, el extraído y el confirmado; la asignación DEBE guardar el monto efectivamente aplicado.
- `FR-0320` Las fechas que sean exclusivamente `YYYY-MM-DD` DEBEN conservar su día calendario; los timestamps DEBEN compararse por su fecha local en `America/Lima`.

## Seguridad e invariantes

- `SEC-0301` En producción el upload DEBE incluir `initData` válido o una sesión web autorizada según el canal.
- `SEC-0302` Las imágenes no deben quedar en URLs públicas ni en base64 persistido en PostgreSQL.
- `SEC-0303` La unicidad de operación se aplica por `academy_id`, no globalmente.
- `SEC-0304` Las extracciones de ambos proveedores, los intentos y la decisión final deben conservarse para auditoría sin guardar secretos del proveedor.
- `SEC-0305` Las consultas de duplicidad DEBEN usar el mismo valor canónico que la persistencia, incluyendo comprobantes históricos con separadores diferentes.
- `SEC-0306` Los diagnósticos de proveedores DEBEN estar sanitizados y no incluir cuerpos de error, API keys, imágenes ni datos completos del comprobante.
- `SEC-0307` La IA DEBE tratarse como señal de extracción; no puede ser la única base de una confirmación financiera y cualquier excepción DEBE conservar una ruta de revisión humana.
- `SEC-0308` Solo la tarea programada autenticada con `CRON_SECRET` puede purgar imágenes vencidas; la purga NO DEBE borrar el recibo, el cargo, la asignación ni la auditoría.
- `SEC-0309` La revisión de un recibo debe serializarse mediante bloqueo de fila y ser idempotente ante aprobaciones concurrentes o reintentos del mismo recibo.
- `SEC-0310` La decisión y actualización del cargo, la asignación, el estado del recibo y la auditoría deben quedar en una única transacción final; la llamada remota de IA no debe ejecutarse dentro de esa transacción.

## Criterios de aceptación

### Escenario: voucher verificable

- Dado un comprobante legible y un monto declarado correcto
- Cuando ambos proveedores extraen los mismos campos críticos con confianza suficiente
- Entonces, si las reglas deterministas también confirman operación única, moneda PEN, monto coincidente y un único cargo vigente con saldo exacto, el recibo queda `verified` y se aplica atómicamente a ese cargo; si alguna condición falla, queda en `needs_review` para revisión humana.

### Escenario: discrepancia entre proveedores

- Dado que los proveedores devuelven datos críticos diferentes
- Cuando termina la primera pasada
- Entonces se repiten ambos proveedores y, si siguen discrepando, el comprobante queda en `needs_review`.

### Escenario: monto inconsistente

- Dado un monto extraído diferente al declarado
- Cuando termina el análisis
- Entonces no se aprueba automáticamente y se marca `needs_review`.

### Escenario: moneda no soportada

- Dado un voucher con moneda ausente, ilegible o diferente de `PEN`
- Cuando termina el análisis
- Entonces no se aprueba automáticamente y se marca `needs_review`.

### Escenario: operación duplicada

- Dado un número de operación ya usado por la academia, aunque tenga separadores o mayúsculas diferentes
- Cuando se recibe otro comprobante con ese número
- Entonces se envía a revisión sin crear un pago duplicado y no puede aprobarse manualmente mientras siga duplicado.

### Escenario: IA no disponible

- Dado que falta un proveedor configurado o los proveedores fallan
- Cuando se sube una imagen válida
- Entonces la API comunica que la revisión automática no está disponible y conserva una ruta de revisión manual.

### Escenario: revisión humana corrige el monto

- Dado un comprobante pendiente con un monto declarado y otro extraído por la IA
- Cuando el revisor autorizado corrige y confirma un monto positivo no mayor que el saldo vigente
- Entonces se aplica exactamente el monto confirmado (también puede ser parcial), la asignación lo conserva y la auditoría registra por separado los tres importes.
- Si el monto supera el saldo vigente, la API lo rechaza sin crear asignación ni alterar el cargo.

### Escenario: pagos concurrentes compiten por un mismo saldo

- Dado dos comprobantes distintos que intentan consumir el mismo cargo, o dos aprobaciones simultáneas del mismo recibo
- Cuando terminan las transacciones
- Entonces el cargo nunca recibe asignaciones por encima de su importe; un recibo cuyo saldo cambió durante el análisis automático permanece en `needs_review`, y reintentar el mismo recibo ya aplicado no crea otra asignación ni otra auditoría.

### Escenario: consenso compara fechas en hora de Lima

- Dado que un proveedor devuelve una fecha-calendario y otro un timestamp con zona
- Cuando ambos representan el mismo día en `America/Lima`
- Entonces sus fechas coinciden; un valor `YYYY-MM-DD` se conserva literalmente y no se desplaza por conversión UTC.

### Escenario: vencimiento de la imagen

- Dado un voucher cuya fecha `submittedAt` supera los 45 días
- Cuando ejecuta la tarea protegida de retención
- Entonces el binario privado y su referencia `file_assets` se eliminan, pero el registro de pago y su auditoría permanecen.

## Contratos y persistencia

- APIs: `POST /api/payments/verify`, `GET /api/payments`, `PATCH /api/payments/review`, `GET /api/payments/file`.
- Servicio compartido: `submitPayment()` para Telegram y portal; `reviewPayment()` para personal web.
- Entidades: `payment_receipts`, `payment_allocations`, `billing_charges`, `file_assets`, `audit_logs`.
- Storage: Neon Object Storage privado en `us-east-2`, con object key, hash, metadata y URL temporal.
- Retención: `GET /api/cron/voucher-retention`, cada día a las 09:00 UTC (04:00 en Lima), protegido por `CRON_SECRET`; procesa hasta 100 imágenes por ejecución.
- Estado persistido: `pending_review`, `needs_review`, `verified` o `rejected`; nunca se informa éxito antes de guardar el recibo.
- `verification_source=consensus` solo se guarda cuando los campos críticos coinciden en una pasada válida.
- `PATCH /api/payments/review` para `action=approve` requiere `reviewedAmount` decimal como texto (máximo dos decimales); la validación definitiva usa el saldo leído dentro de la transacción.

## Alineación UX Writing 2026-09-20

- El portal usa el saldo real del cargo como referencia y pide confirmar el monto que aparece en el comprobante; no prellena una tarifa arbitraria.
- La cola separa pendientes, revisión adicional y verificados; “Aprobar y aplicar al cargo” exige una confirmación accesible.
- La cola identifica monto declarado y monto extraído por separado; la confirmación prellena un monto editable y comunica el saldo disponible. La UI no sustituye la validación del servidor.
- Rechazar un comprobante exige un motivo y los errores/éxitos se anuncian cerca de la acción.
- La interfaz comunica “Dos proveedores extraen y comparan…” y conserva la revisión humana como decisión final ante excepciones.

## Pendientes

- Gemini 3.5 Flash Lite y Gemini 3.6 Flash están aprobados y configurados en Producción. El smoke sintético de texto/visión y el happy path real de Usuario Prueba B pasaron: ambos proveedores concordaron, el recibo quedó `verified` y el cargo 2026-09 quedó `paid`.
- Las reglas de discrepancia, baja confianza, duplicidad, moneda/operación inválida, ausencia de proveedor y fallos de proveedor cuentan con pruebas unitarias. No se ha inducido una falla ni se ha duplicado un pago real en Producción; no hace falta hacerlo para acreditar la lógica.
- La recepción del voucher anterior de Usuario Prueba y su aparición en la cola están demostradas, pero no hay evidencia de una acción final manual de finance (asignar/aprobar/rechazar) ni de apertura del archivo firmado. No alterar ese recibo para probarlo.
- Observar la primera purga diaria programada y revisar el resultado; no invocar manualmente el endpoint con el secreto. La retención conserva recibo/auditoría y elimina imagen/referencia al cumplir 45 días.

## Estado real de implementación

- La remediación de SEC-02, FIN-01, FIN-02 y FIN-04 se implementa en el árbol local y todavía no está publicada. SEC-01 del informe de auditoría era incorrecto: la derivación actual de HMAC coincide con Telegram y se conserva; una prueba con vector fijo independiente evita validar el algoritmo con un generador idéntico.
- FIN-01 no exige mantener una transacción abierta durante la llamada de IA. Se conserva la persistencia del recibo antes de la llamada remota; la decisión final bloquea recibo/cargo, actualiza el saldo con una condición de no-exceso y registra la asignación y auditoría atómicamente. La revisión manual usa monto confirmado y devuelve conflicto si el saldo ya cambió.
- La unicidad por academia, los cargos mensuales por atleta y el canal Telegram del piloto permanecen sin cambios. No se añade migración.

- La tarea de retención está desplegada en Producción (`dpl_<redacted>`, commit `44ea901`), es idempotente y conserva el recibo/auditoría. La ruta respondió 401 sin autorización; no se ejecutó la purga y no se borraron datos en este corte. La primera corrida programada está pendiente de observar.
- Los proveedores Gemini 3.5/3.6 y sus credenciales quedaron configurados en Vercel Production; las pruebas sintéticas de texto/visión pasaron. En Producción, un voucher nuevo de Usuario Prueba B declaró/extrajo S/ 180.00 PEN; ambos modelos completaron una pasada (`ok=true`), el consenso fue `agreed`, con confianza 0.9800 y elegibilidad de autoaplicación. El recibo quedó `verified` y S/ 180.00 se asignaron al cargo `2026-09`, que pasó a `paid`.
- La evidencia del voucher de Usuario Prueba B se obtuvo mediante consulta de solo lectura a metadata del recibo, los intentos (solo modelo/pasada/resultado) y la asignación; no se leyó la imagen ni el número de operación. El voucher anterior de Usuario Prueba permanece en revisión manual y no se modificó.
- Vercel confirma el deployment de Producción asociado al commit `44ea901`; no hubo migración. El happy path automático queda verificado. La lógica de excepciones se prueba a nivel unitario; quedan la acción manual final de review si se desea certificarla y observar la primera purga programada.

## Evidencia operativa de Producción — 2026-09-25

- El usuario envió un voucher desde Telegram y confirmó que el recibo llegó a la cola de pagos de la academia.
- La respuesta del bot indicó que la validación automática no estaba disponible y que la academia debía revisarlo manualmente; el panel también indicó que faltaba configurar un proveedor.
- Resultado: se verificó el trayecto de recepción/persistencia y la alternativa manual; **no** se verificó el consenso ni la autoaplicación en Producción, y no se debe afirmar que el proveedor está habilitado hasta repetir la prueba.
- El revisor autorizado debe seleccionar el cargo y confirmar o rechazar con motivo. No considerar un mensaje de “recibido” como aprobación del pago.
