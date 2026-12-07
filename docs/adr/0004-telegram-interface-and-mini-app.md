# 0004. Menú visual de Telegram y Mini App

- **Fecha:** 2026-09-14
- **Estado:** Aceptado
- **Reemplaza:** Ninguno

## Contexto

El chat debe permanecer disponible para que los usuarios puedan enviar fotografías de comprobantes. Por eso, la interacción principal no debe depender de comandos slash escritos por el usuario.

Telegram ofrece botones y menús visuales para iniciar acciones y una Web App para mostrar una interfaz más rica.

### Restricciones originales

- **Tiempo:** entregar un flujo utilizable sin diseñar un cliente móvil nativo.
- **Presupuesto:** aprovechar Telegram y la Mini App existente, sin añadir un canal conversacional de pago; no se fijó un presupuesto monetario formal en este ADR.
- **Infraestructura:** bot con grammY, webhooks serverless en Vercel y una Mini App servida por HTTPS.
- **Dependencias:** límites de Telegram para menús, Web Apps, tamaño de archivos y duración del estado conversacional.

### Alternativas consideradas

- Usar únicamente comandos slash.
- Construir todo el portal como mensajes de texto.
- Usar la Mini App para todas las interacciones, incluido el envío inicial del voucher.

## Decisión

El bot usará botones visuales como interfaz principal:

- Inline keyboards y menú contextual para acciones frecuentes.
- Flujo persistente para seleccionar academia, atleta, medio de pago y monto.
- Estado conversacional almacenado en telegram_flow_sessions para funcionar con webhooks serverless.
- La Mini App se abrirá desde Telegram para consultar clases, perfiles, pagos y estado de cuenta.
- Los comandos slash se conservan únicamente como fallback técnico, recuperación y pruebas.

El chat queda reservado para mensajes y fotografías de vouchers. La Mini App no reemplaza el bot; cada superficie tiene una responsabilidad distinta.

## Consecuencias

- **Beneficio:** mejor experiencia para usuarios no técnicos y menos errores de escritura.
- **Beneficio:** la conversación puede esperar una fotografía sin perder el contexto.
- **Beneficio:** el estado funciona aunque la función serverless se reinicie.
- **Coste o limitación:** hay que diseñar estados expirados y cancelación de flujos.
- **Impacto operativo:** Telegram impone límites de tamaño y formato para archivos; la Mini App requiere HTTPS y una URL pública.

### Disparador de reevaluación (Review Trigger)

- Si una interacción esencial no puede representarse de forma segura con botones, el bot o la Mini App.
- Si se pierden o duplican actualizaciones del webhook en dos incidentes dentro de un mismo mes.
- Si el flujo de vouchers requiere archivos o formularios que excedan los límites operativos de Telegram.
