# 0009. Neon Auth administrado para el acceso web

- **Fecha:** 2026-09-14
- **Estado:** Aceptado
- **Reemplaza:** ADR-0003 en la parte de sesiones web propias

## Contexto

Cracks-Bot necesita separar la autenticación de personal web de la autorización B2B2C. El dueño del SaaS y el personal de academia deben autenticarse con un proveedor web, mientras que apoderados y atletas usan Telegram Web App.

Mantener OAuth, cookies, expiración, revocación y sincronización de sesiones dentro del código de negocio aumenta el mantenimiento y el riesgo operativo. El proyecto ya utiliza Neon y el branch de producción tiene Neon Auth habilitado.

### Restricciones originales

- **Tiempo:** evitar construir y mantener un proveedor de identidad propio antes del piloto.
- **Presupuesto:** reutilizar la infraestructura Neon ya adoptada y reducir código de seguridad propio; no se fijó un presupuesto monetario formal en este ADR.
- **Infraestructura:** Neon Auth por branch/ambiente, Next.js en Vercel y Google como proveedor OAuth inicial.
- **Dependencias:** `@neondatabase/auth`, Neon Auth, Google OAuth, cookies de sesión y las tablas de autorización propias de Cracks-Bot.

### Alternativas consideradas

- Mantener sesiones y Google OAuth propios: descartado por mayor superficie de seguridad y mantenimiento.
- Usar Supabase Auth: no elegido porque el proyecto ya tiene Neon como backend y Neon Auth cubre la necesidad.
- Usar Telegram como login del personal web: descartado porque no ofrece la separación y recuperación esperadas para operadores.

## Decisión

- Neon Auth administra la identidad web, OAuth con Google, sesiones, cookies, refresh y logout.
- Next.js consume Neon Auth mediante `@neondatabase/auth` y su integración para App Router.
- `users` conserva la identidad de dominio y guarda `neon_auth_user_id` como vínculo estable con Neon Auth.
- `platform_members`, `academy_memberships` y `academy_invitations` siguen siendo la fuente de autorización de negocio.
- Telegram `initData` continúa siendo el límite de autenticación para usuarios finales y no se reemplaza por Neon Auth.
- No se exponen rutas de signup web dentro de Cracks-Bot; una identidad Neon Auth sin correo owner o invitación válida no recibe acceso de dashboard.

## Consecuencias

- **Beneficio:** menos código propio de seguridad y sesiones.
- **Beneficio:** las sesiones y la configuración de Auth pueden acompañar el branching de Neon.
- **Beneficio:** Google se configura en Neon Auth; la aplicación no maneja el intercambio de tokens del proveedor.
- **Beneficio:** se conserva el control de roles, tenants y permisos en el dominio de Cracks-Bot.
- **Coste o limitación:** Neon Auth debe estar habilitado y configurado por branch/ambiente.
- **Impacto operativo:** se necesita `NEON_AUTH_BASE_URL` y un `NEON_AUTH_COOKIE_SECRET` por ambiente; las tablas legacy se conservan temporalmente para una limpieza posterior, pero ya no participan en el flujo activo.

### Disparador de reevaluación (Review Trigger)

- Si Neon Auth no cubre un requisito obligatorio de identidad, como MFA, SAML/SCIM, recuperación o un proveedor OAuth requerido por clientes empresariales.
- Si la autenticación web presenta una tasa de error superior al 1% durante siete días consecutivos o dos incidentes críticos en 30 días.
- Si la configuración impide reproducir pruebas locales de forma segura, sin riesgo de apuntar a Neon de Producción.

## Configuración requerida

1. En Neon Auth, agregar los dominios confiables `http://localhost:3000` y `https://app.example.com`.
2. Activar Google como proveedor OAuth en `Auth > Configuration`.
3. Copiar el `Auth URL` a `NEON_AUTH_BASE_URL`.
4. Generar un secreto independiente de al menos 32 caracteres para `NEON_AUTH_COOKIE_SECRET`.
5. Definir `PLATFORM_OWNER_EMAIL` con el correo Google del dueño de Cracks-Bot.
