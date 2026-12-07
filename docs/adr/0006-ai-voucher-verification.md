# 0006. Gemini como verificador asistido de vouchers

- **Fecha:** 2026-09-14
- **Estado:** Superado por ADR-0011
- **Reemplaza:** Ninguno
- **Superado por:** [ADR-0011](./0011-dual-provider-voucher-consensus.md)

## Contexto

Los pagos de las academias se reciben por Yape o Plin, sin una pasarela bancaria integrada. La plataforma necesita leer monto, fecha y número de operación de una fotografía, pero la visión artificial puede equivocarse.

### Restricciones originales

- **Tiempo:** validar el flujo de comprobantes sin integrar una pasarela bancaria durante el MVP.
- **Presupuesto:** usar IA solo como asistencia y mantener controlado el coste por comprobante; no se fijó un presupuesto monetario formal en este ADR.
- **Infraestructura:** procesamiento serverless en Vercel, datos en Neon y almacenamiento privado separado para las imágenes.
- **Dependencias:** Google Gemini Vision, formatos de vouchers de Yape/Plin y revisión manual por personal autorizado.

### Alternativas consideradas

- Aprobar automáticamente cualquier resultado de OCR.
- Usar una pasarela bancaria desde el inicio.
- Guardar las imágenes directamente como base64 en PostgreSQL.
- Depender de revisión manual para todos los pagos.

## Decisión

Gemini Vision se utilizará como extractor y señal de confianza, no como autoridad única para aprobar pagos.

El pipeline debe:

1. Validar tipo y tamaño de imagen.
2. Extraer únicamente datos visibles.
3. Comparar el monto extraído con el monto declarado.
4. Validar que la fecha sea plausible.
5. Exigir un número de operación para una aprobación automática.
6. Rechazar duplicados dentro de la misma academia.
7. Marcar needs_review cuando falte información, exista baja confianza o falle la IA.
8. Permitir revisión manual por personal autorizado.
9. Guardar el resultado de IA y la decisión final para auditoría.

La unicidad del número de operación es por academia, no global entre todas las academias.

## Consecuencias

- **Beneficio:** automatiza la mayor parte de la revisión sin fingir certeza absoluta.
- **Beneficio:** mantiene una ruta manual cuando Gemini falla.
- **Beneficio:** reduce duplicados y errores de conciliación.
- **Beneficio:** permite cambiar el proveedor de IA mediante un adaptador.
- **Coste o limitación:** hay coste y latencia por llamada a Gemini.
- **Impacto operativo:** algunos vouchers requerirán intervención humana; las imágenes son datos sensibles y necesitan almacenamiento privado y retención definida.

### Disparador de reevaluación (Review Trigger)

- Si, después de revisar manualmente al menos 100 vouchers, la tasa de decisiones automáticas incorrectas supera el 5%.
- Si se confirma una aprobación incorrecta por duplicidad o por datos extraídos de forma errónea; la revisión es inmediata.
- Si la latencia p95 del análisis supera 10 segundos durante siete días consecutivos o el coste por voucher supera el presupuesto mensual aprobado.

## Pendientes

- Validar en un journey desplegado la persistencia del flujo de upload web y su recuperación ante fallo del proveedor.
- Definir política de retención y eliminación de imágenes.
