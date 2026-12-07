# 0010. Transacciones atómicas para comprobantes y conciliación

- **Fecha:** 2026-09-15
- **Estado:** Aceptado
- **Reemplaza:** Ninguno

## Contexto

El flujo de vouchers escribe un archivo privado, metadata del archivo, un comprobante, una decisión de validación, una posible asignación al cargo y una auditoría. El driver HTTP de Neon es adecuado para consultas simples, pero no ofrece una frontera transaccional para la conciliación. Un fallo entre esas escrituras podría dejar un pago verificado sin cargo aplicado o un cargo pagado sin trazabilidad.

### Restricciones originales

- **Tiempo:** cerrar el MVP sin introducir una capa de servicios separada.
- **Presupuesto:** conservar el driver HTTP de bajo overhead para lecturas y escrituras simples; usar conexiones de pool solo en el caso crítico.
- **Infraestructura:** Vercel serverless, Neon PostgreSQL y Object Storage privado.
- **Dependencias:** `@neondatabase/serverless`, Drizzle `neon-serverless`, migraciones Drizzle y `file_assets`.

## Decisión

- Mantener `db/index.ts` con `neon-http` para operaciones simples.
- Usar `db/transaction.ts` con `Pool` de `@neondatabase/serverless` y `drizzle-orm/neon-serverless` únicamente para `submitPayment()` y `reviewPayment()`.
- Crear y cerrar el pool dentro de la request para no dejar conexiones abiertas en funciones serverless.
- Guardar primero el objeto y el recibo inicial; si la transacción falla, intentar eliminar el objeto huérfano.
- Ejecutar dentro de la transacción la decisión persistida, la asignación del pago, la actualización del saldo y el audit log.

## Consecuencias

- **Beneficio:** recibo, cargo, asignación y auditoría se confirman o revierten juntos.
- **Beneficio:** se limita el cambio de driver a un flujo financiero de alto riesgo.
- **Coste:** cada request crítica abre un pool transaccional y debe cerrarlo explícitamente.
- **Coste:** el objeto de storage no participa en la transacción SQL; la limpieza de huérfanos sigue siendo compensatoria.
- **Impacto operativo:** errores de Gemini quedan como `pending_review`; errores de storage o Neon no se presentan como pago confirmado.

### Disparador de reevaluación (Review Trigger)

- Si el volumen de conciliaciones o la duración de transacciones provoca agotamiento de conexiones o p95 superior a 2 segundos durante siete días.
- Si Neon ofrece una integración transaccional HTTP estable que elimine el pool por request sin perder atomicidad.
- Si aparecen múltiples consumidores asíncronos y se necesita una cola/workflow durable para separar upload, OCR y conciliación.
