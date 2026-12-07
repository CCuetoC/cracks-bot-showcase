# 0011. Consenso de dos proveedores para validar vouchers

- **Fecha:** 2026-09-15
- **Estado:** Aceptado
- **Reemplaza:** ADR-0006

## Contexto

La primera implementación usaba Gemini como extractor único. Aunque la decisión financiera siempre dependía de reglas deterministas en PostgreSQL, una única extracción podía introducir errores silenciosos en monto, fecha u operación. El MVP necesita conservar un coste controlado y una ruta manual, pero también reducir la probabilidad de autoaplicar un comprobante mal leído.

El MVP mantiene Yape y Plin como medios de pago de la academia. Las familias ya conocen ese flujo y suelen reenviar el comprobante desde Telegram, por lo que introducir una pasarela desde el primer día añadiría fricción, contratos, conciliación bancaria y comisiones o costos de procesamiento antes de validar el producto. Esta decisión no afirma que un voucher sea más seguro que una confirmación bancaria: acepta un riesgo operativo acotado y lo reduce con controles técnicos, consenso y revisión humana.

### Restricciones originales

- **Tiempo:** cerrar el flujo de vouchers sin integrar una pasarela bancaria durante el MVP.
- **Presupuesto:** priorizar proveedores con cuota gratuita o coste controlado; no asumir que una cuota gratuita es permanente ni suficiente para producción.
- **Modelo económico:** evitar comisiones, costos fijos y obligaciones comerciales de una pasarela durante el MVP; el costo por comprobante de IA debe mantenerse controlado.
- **Adopción:** conservar un flujo que las familias ya entienden: yapear o plinear y reenviar el comprobante.
- **Infraestructura:** ejecutar desde Route Handlers de Next.js en Vercel, conservar los archivos en Neon Object Storage privado y persistir la auditoría en Neon PostgreSQL.
- **Dependencias:** Gemini como proveedor primario predeterminado en código y un segundo proveedor multimodal seleccionable mediante adaptador; la disponibilidad de cada proveedor puede variar por cuenta, modelo y región y no se asume activa en Producción.

### Alternativas consideradas

- Confiar en un solo proveedor y aumentar únicamente el umbral de confianza.
- Integrar una pasarela de pago desde el inicio para obtener una confirmación bancaria directa.
- Consultar cinco proveedores en cada voucher en producción.
- Ejecutar dos proveedores de forma secuencial en todas las solicitudes.
- Mantener dos proveedores independientes en paralelo y repetir únicamente cuando exista discrepancia o fallo.

## Decisión

El sistema usará un proveedor primario y uno secundario configurables. Ambos recibirán la misma imagen y el mismo contrato de extracción estructurada. La IA produce señales; la base de datos y las reglas de negocio siguen siendo la autoridad para monto, fecha, unicidad y cargo.

La mitigación será por capas y no dependerá de la IA como prueba bancaria: se valida el canal y el archivo, se comparan dos extracciones, se normalizan moneda y operación, se verifica monto/fecha/cargo contra Neon, se bloquean duplicados, se persiste todo de forma transaccional y se conserva una revisión humana para cualquier excepción.

El orquestador debe:

1. Ejecutar los dos proveedores en paralelo en la primera pasada.
2. Comparar campos críticos normalizados: tipo de comprobante, monto, moneda, fecha y número de operación.
3. Habilitar la elegibilidad para autoaplicar solo cuando ambos coincidan.
4. Repetir ambos cuando los dos respondan con discrepancias.
5. Reintentar únicamente al proveedor que falle en la primera pasada.
6. Mantener `needs_review` cuando la segunda pasada tampoco coincide.
7. Mantener `pending_review` cuando los proveedores no estén disponibles.
8. Conservar la extracción, los estados y los intentos sanitizados para auditoría, sin imágenes ni secretos.

La ausencia de un segundo proveedor nunca habilita la autoaplicación. Los adaptadores activos cubren Gemini 3.5, Gemini 3.6, Groq con Qwen y OpenRouter con Muse Spark; Gemini admite una clave/modelo primario y otro secundario, por lo que el benchmark ejecuta cuatro configuraciones activas. Los proveedores descartados se conservan únicamente en la investigación histórica y no participan en runtime ni en decisiones de pago. Cambiar el proveedor no cambia el contrato del servicio de pagos.

## Consecuencias

- **Beneficio:** reduce falsos positivos sin convertir el acuerdo de dos modelos en autoridad financiera.
- **Beneficio:** mantiene el voucher persistido y revisable cuando hay discrepancia, error o cuota agotada.
- **Beneficio:** limita el coste de repetición: la segunda pasada ocurre solo cuando es necesaria.
- **Beneficio:** evita comisiones y complejidad de una pasarela durante la validación del MVP y conserva un flujo familiar para las familias.
- **Coste o limitación:** una validación acordada consume dos llamadas y puede aumentar latencia.
- **Coste o limitación:** el voucher no es una confirmación bancaria criptográfica; existe riesgo residual de falsificación, duplicidad o lectura incorrecta.
- **Coste o limitación:** las cuotas gratuitas, modelos y límites de proveedores deben verificarse por ambiente; no forman parte del contrato de negocio.
- **Impacto operativo:** los adaptadores usan JSON estructurado cuando el proveedor lo soporta, un reintento de transporte para errores transitorios y solo honran un `Retry-After` corto para `429`; una cuota agotada sin espera explícita queda visible para revisión.
- **Impacto operativo:** la revisión humana es la última barrera para excepciones; no se presenta la aprobación automática como garantía bancaria.
- **Impacto operativo:** antes del piloto se debe configurar y probar un proveedor secundario real; sin él, todos los vouchers quedan en revisión.

### Disparador de reevaluación (Review Trigger)

- Si la tasa de desacuerdo entre proveedores supera el 20% en 100 vouchers anonimizados revisados manualmente.
- Si la latencia p95 del consenso supera 15 segundos durante siete días consecutivos o la tasa de fallos/reintentos supera el 5%.
- Si cambia el proveedor primario, el modelo comercial de cuotas gratuitas, la necesidad de procesar más de 10.000 vouchers mensuales o una pasarela ofrece una relación costo/seguridad claramente mejor.

## Pendientes

- Gemini 3.5 y 3.6 completaron el flujo de consenso de un voucher en Producción el 2026-09-27; el cargo de S/ 180 quedó aplicado. El voucher anterior de Usuario Prueba permanece en revisión manual y no debe reprocesarse durante las pruebas; ver [`SPEC-0004`](../specs/0004-payment-voucher-verification.md).
- Definir retención y limpieza de objetos huérfanos.
