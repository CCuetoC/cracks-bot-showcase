# Pruebas end-to-end del piloto

No ejecutar suites automatizadas que escriban datos contra academias reales de Producción. El usuario confirmó pruebas manuales anteriores en Academia Piloto A y el flujo de pago Telegram/Gemini; Academia Piloto A está en Producción, no es una base de QA. Toda nueva mutación productiva requiere autorización explícita y un plan de recuperación. Las pruebas automatizadas deben usar tenants, identidades y datos sintéticos en una base aislada.

Las entregas aprobadas se publican desde GitHub `CCuetoC/cracks-bot`, rama `main`; Vercel Production sigue esa rama y despliega automáticamente. No hace falta crear ni validar un deployment de otra rama para completar la publicación. Si un enlace de login falla, diagnosticar el dominio y la respuesta exactos del flujo de autenticación; no confundir errores de acceso al hosting con la identidad o membresía de Cracks-Bot.

**Estado de preparación:** existe una conexión Neon QA separada para el smoke test de solo lectura, pero no hay comando `test:e2e` ni configuración Playwright. Los journeys siguientes son una matriz de regresión futura y no invalidan los recorridos manuales ya completados en Producción. Una academia productiva no es un sandbox.

El webhook del bot QA solo debe apuntar a un deployment/endpoint de QA controlado. Registrar el destino con fecha/commit y verificar `getWebhookInfo`; un health check HTTP no prueba que Telegram esté enviando actualizaciones a ese deployment. No cambiar el webhook del bot de Producción durante estas pruebas.

## Journeys

1. `platform_owner`: inicia sesión con Neon Auth, crea una academia y genera una invitación de owner.
2. `academy_owner`: inicia sesión, selecciona la academia, configura grupo/tarifa/horario y genera sesiones.
3. `guardian`: acepta dos deep links Telegram, ve ambos hijos y consulta clases/estado de cuenta.
4. `athlete adulto`: acepta su deep link y ve únicamente su propio perfil.
5. `academy_owner` o `academy_admin`: abre una sesión y pasa lista. La asistencia owner/admin ya fue probada manualmente en Academia Piloto A; el entrenador no es un actor de la aplicación y no requiere cuenta/journey. La membresía histórica `coach` se mantiene denegada. Si se automatiza regresión, cubrir idempotencia y roles sin crear accesos de entrenador.
6. `guardian`: sube un voucher desde Telegram y desde `/portal`. El envío por Telegram con consenso Gemini se probó en Producción; falta evidencia del canal `/portal` y el cierre manual de revisión.
7. `finance`: revisa, asigna o rechaza el voucher; el archivo solo abre con URL firmada.
8. `cross-tenant`: intenta reutilizar `academyId`, `athleteId`, `sessionId` y `receiptId` de otra academia.
9. `platform_owner`: futura prueba con academia y base sintéticas aisladas: suspende/archiva, verifica bloqueo en páginas/API/Telegram y reactiva sin perder datos. El usuario ya recorrió suspensión, archivo y reactivación desde la UI de Academia Piloto A en Producción; no repetir esas mutaciones con el tenant real. La denegación/restauración por superficie sigue pendiente (SPEC-0006).

## Evidencia de salida

Conservar el commit de código, el identificador de la rama Neon de QA y el resultado por journey. Separar disponibilidad de la aplicación, éxito del login Google y autorización de la membresía. Registrar `401`, `403`, `409` o `503` esperados, pero no guardar tokens, cookies, vouchers, datos personales ni URLs firmadas en capturas o tickets.
