# 0001. Monolito modular con Next.js y Vercel

- **Fecha:** 2026-09-14
- **Estado:** Aceptado
- **Reemplaza:** Ninguno

## Contexto

Cracks-Bot necesita servir tres experiencias relacionadas y mantener una base común de identidad, autorización y dominio:

1. La Mini App de Telegram para apoderados y atletas.
2. El dashboard web de cada academia.
3. El panel web de administración de la plataforma.

Separarlas físicamente desde el primer día aumentaría el coste operativo y duplicaría configuración, autenticación y despliegues. Al mismo tiempo, mezclar todas las responsabilidades en componentes sin límites claros dificultaría la evolución.

### Restricciones originales

- **Tiempo:** validar el MVP con un equipo pequeño antes de operar varios despliegues.
- **Presupuesto:** mantener bajo el coste fijo de hosting, observabilidad y operación durante la validación inicial; no se fijó un límite monetario formal en este ADR.
- **Infraestructura:** Vercel serverless, Next.js App Router, Neon PostgreSQL y Telegram como superficies ya elegidas.
- **Dependencias:** los límites de Next.js, Vercel, Neon, grammY y Telegram Web Apps condicionan el diseño inicial.

### Alternativas consideradas

- Tres proyectos Vercel independientes desde el inicio.
- Microservicios para bot, dashboards y procesamiento de pagos.
- Un frontend único sin separación de layouts ni módulos.

## Decisión

Se utilizará un monolito modular en Next.js App Router, TypeScript y Tailwind CSS, desplegado inicialmente como un único proyecto de Vercel.

Las tres experiencias se separan por rutas, layouts, permisos y módulos de dominio, pero comparten el mismo backend de aplicación:

- Mini App de Telegram.
- Dashboard de academia.
- Panel de plataforma.

La separación de rutas no se considera un límite de seguridad. La seguridad se aplica en el servidor mediante autenticación, autorización por rol y aislamiento por tenant.

Se evaluará separar despliegues únicamente cuando exista una necesidad concreta de independencia de ciclos de release, equipos, escalado o superficie de riesgo.

## Consecuencias

- **Beneficio:** menor complejidad inicial y menor coste.
- **Beneficio:** un único pipeline de despliegue y observabilidad.
- **Beneficio:** reutilización de tipos, casos de uso y componentes.
- **Beneficio:** migración futura posible hacia servicios separados porque los módulos tienen límites explícitos.
- **Coste o limitación:** un fallo de build puede afectar las tres superficies.
- **Coste o limitación:** requiere disciplina para no crear dependencias cruzadas entre módulos.
- **Impacto operativo:** los límites de autorización deben probarse en cada endpoint.

### Disparador de reevaluación (Review Trigger)

- Si se necesitan al menos dos ciclos de release independientes en un mismo mes.
- Si un fallo de build o despliegue de una superficie bloquea las otras en dos releases consecutivos.
- Si una superficie requiere aislamiento de secretos, permisos o escalado que no pueda lograrse de forma segura dentro del monolito.

## Pendientes

- Completar pruebas end-to-end por superficie; su estado actual se registra en [`docs/project-status.md`](../project-status.md).
