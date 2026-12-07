# 0002. Multitenancy con PostgreSQL compartido y aislamiento por academia

- **Fecha:** 2026-09-14
- **Estado:** Aceptado
- **Reemplaza:** Ninguno

## Contexto

Cracks-Bot es B2B2C: una persona puede pertenecer a varias academias y tener un rol diferente en cada una. Las academias son los tenants B2B; sus apoderados, atletas y personal son usuarios del lado B2C/B2B.

Crear una base de datos por academia desde el inicio elevaría el coste de migraciones, operación y reporting. Un único esquema compartido permite crecer más rápido, siempre que el aislamiento sea explícito y verificable.

### Restricciones originales

- **Tiempo:** priorizar la validación del producto B2B2C antes de operar infraestructura por tenant.
- **Presupuesto:** evitar el coste fijo y operativo de una base por academia; no se fijó un límite monetario formal en este ADR.
- **Infraestructura:** Neon PostgreSQL compartido, Drizzle y funciones serverless en Vercel.
- **Dependencias:** los reportes del dueño del SaaS necesitan consultas globales y las operaciones de academia necesitan aislamiento por `academy_id`.

### Alternativas consideradas

- Base de datos por academia.
- Esquema PostgreSQL por academia.
- Una identidad de usuario separada por cada tenant.

## Decisión

Se utilizará una base PostgreSQL compartida en Neon con aislamiento lógico por academy_id:

- users representa la identidad global de una persona.
- academies representa cada tenant.
- academy_memberships asigna roles por academia.
- platform_members separa el control global de la plataforma.
- Las tablas operativas incluyen academy_id.
- Las relaciones críticas usan claves foráneas compuestas con academy_id.
- El contexto del tenant se deriva del actor autenticado o del vínculo Telegram validado.

El academy_id recibido por una API se trata como una referencia a validar, nunca como una autorización. El servidor debe comprobar que el actor puede operar esa academia antes de leer o escribir datos.

## Consecuencias

- **Beneficio:** una sola estrategia de migraciones.
- **Beneficio:** reporting global para el dueño de Cracks-Bot.
- **Beneficio:** una persona puede tener múltiples membresías sin duplicar su identidad.
- **Beneficio:** permite crecer desde pocas academias sin operar bases independientes.
- **Coste o limitación:** un error de autorización podría exponer datos entre tenants.
- **Impacto operativo:** todas las consultas nuevas deben incluir el filtro de tenant correcto y las pruebas deben incluir casos de cross-tenant access.

### Disparador de reevaluación (Review Trigger)

- Ante cualquier exposición confirmada de datos entre academias; la revisión es inmediata.
- Si una consulta operativa por tenant supera un p95 de 500 ms durante siete días consecutivos.
- Al superar 100 academias activas, revisar si el aislamiento lógico y el rendimiento siguen cumpliendo los objetivos operativos.

## Pendientes

- Completar pruebas automatizadas de aislamiento entre academias.
- Añadir revisiones de autorización a cada endpoint que consulte datos operativos.
