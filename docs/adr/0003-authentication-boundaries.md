# 0003. Límites de autenticación por tipo de usuario

- **Fecha:** 2026-09-14
- **Estado:** Superado parcialmente por ADR-0009
- **Reemplaza:** Ninguno
- **Reemplazada por:** ADR-0009 en la implementación de sesiones web

> Esta ADR conserva el razonamiento original sobre la separación entre Telegram y el acceso web. Para la decisión vigente sobre proveedor de identidad, sesiones y OAuth web, consultar [ADR-0009](./0009-neon-managed-auth.md).

## Contexto

Los usuarios finales necesitan una experiencia sin formularios de login dentro de Telegram. Los dueños y administradores de academias manejan información operativa y necesitan una sesión web controlable. El dueño de Cracks-Bot necesita además un ámbito de plataforma separado del ámbito de cualquier academia.

Telegram identifica al usuario dentro de la Mini App mediante initData firmado por el bot. Esa identidad no debe confundirse con una sesión web de administrador.

### Restricciones originales

- **Tiempo:** reducir fricción para usuarios finales y evitar construir un sistema de identidad completo durante el MVP.
- **Presupuesto:** reutilizar los proveedores ya previstos; no se fijó un presupuesto monetario formal para autenticación en este ADR.
- **Infraestructura:** Telegram Web App para usuarios finales y una aplicación web en Vercel para personal operativo.
- **Dependencias:** Telegram `initData`, OAuth web y el modelo de membresías por academia/plataforma.

### Alternativas consideradas

- Usar Telegram como login universal para todos.
- Solicitar email y contraseña a cada apoderado.
- Usar Telegram como segundo factor obligatorio para cada administrador.
- Compartir directamente el token OAuth con el navegador.

## Decisión

Se usarán dos límites de autenticación:

### Usuarios finales

- Acceden mediante Telegram Web App.
- El servidor valida criptográficamente initData con el token del bot.
- El vínculo real se resuelve mediante telegram_bindings y la membresía de la academia.
- guardian y athlete no obtienen acceso al dashboard web por defecto.

### Personal web

- `academy_owner`, `academy_admin`, `finance` y `viewer` acceden mediante Google OAuth. El diseño inicial contemplaba también `coach`; la política de producto posterior le niega el dashboard, las APIs y el bot. El enum conserva ese valor solo por compatibilidad histórica (ver [SPEC-0003](../specs/0003-schedules-and-attendance.md)).
- El dueño y el equipo de Cracks-Bot acceden mediante Google OAuth y platform_members.
- La aplicación crea una sesión propia con token aleatorio almacenado como hash en auth_sessions.
- Las cookies de sesión son HttpOnly, Secure en producción y SameSite=Lax.
- El acceso se concede por invitación, membresía existente o el correo explícitamente configurado para platform_owner.

Telegram no se utiliza como segundo factor obligatorio para el personal web. Si se necesitara step-up authentication en el futuro, se agregará como decisión separada.

## Consecuencias

- **Beneficio:** la Mini App mantiene una fricción mínima para usuarios finales.
- **Beneficio:** los dashboards tienen sesiones revocables y auditables.
- **Beneficio:** la autorización puede distinguir platform scope de academy scope.
- **Beneficio:** la identidad global puede vincular varios proveedores en el futuro.
- **Coste o limitación:** se mantienen dos flujos de autenticación.
- **Impacto operativo:** Google OAuth requiere configuración por ambiente; el acceso por correo passwordless queda como una futura extensión y no como un bypass.

### Disparador de reevaluación (Review Trigger)

- Si usuarios finales necesitan acceder al dashboard web o personal web necesita una identidad distinta de la cuenta operativa actual.
- Si se exige MFA/step-up, SAML u otro requisito de identidad que el proveedor vigente no cubra.
- Si se confirma que la validación de identidad de Telegram no permite resolver de forma confiable el usuario y su tenant.

## Pendientes

- La sesión web propia quedó reemplazada por Neon Auth en ADR-0009; no implementar login passwordless propio sin una nueva decisión.
- La autenticación Google de cuentas autorizadas se verificó en Producción; el acceso de negocio se determina por las membresías e invitaciones de Neon Auth.
