# 0005. Neon y Drizzle con conexiones diferenciadas

- **Fecha:** 2026-09-14
- **Estado:** Aceptado
- **Reemplaza:** Ninguno

## Contexto

Las funciones de Vercel son serverless y pueden recibir tráfico concurrente y discontinuo. Las migraciones de esquema tienen necesidades diferentes a las consultas normales de la aplicación.

Neon ofrece una conexión pooled para tráfico de aplicación y una conexión directa para operaciones que requieren una sesión o administración del esquema.

### Restricciones originales

- **Tiempo:** mantener migraciones reproducibles sin bloquear la validación del MVP.
- **Presupuesto:** controlar conexiones y consumo de base de datos en un entorno serverless; no se fijó un presupuesto monetario formal en este ADR.
- **Infraestructura:** Vercel puede crear múltiples instancias concurrentes y Neon ofrece endpoints pooled y directos.
- **Dependencias:** Drizzle ORM/Drizzle Kit, `@neondatabase/serverless`, Neon branching y el pipeline de despliegue.

### Alternativas consideradas

- Conexión directa desde cada función.
- Ejecutar migraciones automáticamente durante el build.
- Consultas SQL dispersas sin ORM ni historial de migraciones.

## Decisión

Se utilizará Drizzle ORM con @neondatabase/serverless:

- DATABASE_URL pooled para las consultas de la aplicación en Vercel.
- DATABASE_URL_UNPOOLED directo para Drizzle Kit, migraciones y tareas administrativas.
- El esquema se mantiene en db/schema.ts.
- Las migraciones versionadas se mantienen en drizzle/.
- Los cambios de esquema se prueban antes en una rama de Neon cuando sea posible.

Las migraciones no se ejecutan automáticamente durante next build ni durante cada request de producción.

## Consecuencias

- **Beneficio:** menor riesgo de agotar conexiones en funciones serverless.
- **Beneficio:** cambios de esquema trazables y reproducibles.
- **Beneficio:** separación clara entre runtime y administración de base de datos.
- **Coste o limitación:** el despliegue requiere un paso explícito de migración.
- **Impacto operativo:** deben mantenerse dos variables de conexión correctamente configuradas y la conexión pooled no debe utilizarse para operaciones que dependan de estado de sesión.

### Disparador de reevaluación (Review Trigger)

- Si se producen dos o más incidentes de agotamiento del pool o timeouts de conexión en un periodo de 30 días.
- Si las consultas operativas alcanzan un p95 superior a 500 ms durante siete días consecutivos por causa de la estrategia de conexión.
- Si un flujo crítico necesita transacciones o estado de sesión incompatibles con el endpoint pooled.
