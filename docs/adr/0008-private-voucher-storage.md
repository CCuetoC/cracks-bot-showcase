# 0008. Almacenamiento privado de imágenes de vouchers

- **Fecha:** 2026-09-14
- **Estado:** Aceptado
- **Reemplaza:** Ninguno

## Contexto

Los vouchers contienen información de pagos y no deben exponerse desde URLs públicas ni almacenarse como base64 dentro de PostgreSQL. El esquema ya separa metadata de archivos mediante `file_assets`.

### Restricciones originales

- **Tiempo:** resolver el almacenamiento antes de activar el upload real de vouchers en producción.
- **Presupuesto:** evitar que imágenes sensibles hagan crecer innecesariamente el coste de Neon; el presupuesto de almacenamiento aún no está definido.
- **Infraestructura:** funciones serverless en Vercel y Neon como base de datos; la función no debe depender de un disco local persistente.
- **Dependencias:** Vercel Blob o Neon Object Storage, URLs firmadas, política de retención y autorización por academia.

### Alternativas consideradas

- Guardar base64 en `payment_receipts`.
- Guardar imágenes en una carpeta local de la función serverless.
- Exponer públicamente los archivos para simplificar el MVP.

## Decisión

Guardar los binarios en un proveedor de object storage privado y guardar en Neon únicamente:

- provider.
- object_key.
- mime_type.
- tamaño y hash.
- relación con academy_id y payment_receipt.

El acceso a una imagen debe producirse mediante una URL temporal o una descarga autorizada por el servidor. Se elige Neon Object Storage con bucket privado en la región compatible `us-east-2`. La aplicación usa el endpoint S3-compatible con credenciales de servidor, object keys tenant-scoped y URLs firmadas de corta duración. PostgreSQL conserva únicamente metadata en `file_assets` y la relación desde `payment_receipts`.

## Consecuencias

- **Beneficio:** la base de datos no crece con blobs binarios.
- **Beneficio:** las imágenes pueden mantenerse privadas.
- **Beneficio:** el hash permite detectar reenvíos del mismo archivo.
- **Coste o limitación:** añade una credencial y un servicio de almacenamiento.
- **Impacto operativo:** las imágenes privadas se retienen 45 días desde el envío; la tarea diaria `GET /api/cron/voucher-retention` las elimina con `CRON_SECRET`. Se conserva el registro del pago y su auditoría. La activación requiere configurar el secreto y desplegar el cron; la revisión depende de URLs firmadas correctamente protegidas.
- **Implementación:** `lib/storage/neon-object-storage.ts` encapsula upload privado, descarga firmada, eliminación y hash SHA-256.

### Disparador de reevaluación (Review Trigger)

- Si ninguno de los proveedores candidatos ofrece URLs firmadas, retención configurable y autorización compatible con el modelo por academia.
- Si el coste de almacenamiento supera el presupuesto mensual aprobado o el volumen mensual excede 10 GB durante tres meses consecutivos.
- Si una obligación contractual o regulatoria exige una región, retención o mecanismo de eliminación que el proveedor elegido no cubre.

## Pendientes

- Al momento de esta decisión (2026-09-15), los buckets privados de prueba/producción y sus credenciales separadas se habían provisionado. La verificación operativa más reciente debe consultarse en [`docs/project-status.md`](../project-status.md); este ADR no sustituye el estado actual de variables/servicios.
- Configurar `CRON_SECRET` en Vercel Producción y comprobar la primera ejecución después del despliegue. El cron purga hasta 100 imágenes por ejecución; revisar si el volumen real requiere reconciliación de objetos huérfanos.
