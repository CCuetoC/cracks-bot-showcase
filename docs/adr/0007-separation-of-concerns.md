# 0007. Separación de responsabilidades dentro del monolito

- **Fecha:** 2026-09-14
- **Estado:** Aceptado
- **Reemplaza:** Ninguno

## Contexto

Un único proyecto Next.js no debe convertirse en una aplicación donde las pantallas contengan consultas SQL, reglas de negocio, llamadas a Gemini y mensajes de Telegram mezclados.

La arquitectura necesita conservar Separation of Concerns aunque el despliegue sea único.

### Restricciones originales

- **Tiempo:** avanzar el MVP sin convertir cada flujo en un framework interno.
- **Presupuesto:** mantener un solo despliegue y un equipo operativo pequeño; no se fijó un presupuesto monetario formal en este ADR.
- **Infraestructura:** un proyecto Next.js con App Router y funciones serverless en Vercel.
- **Dependencias:** React/Next.js, Drizzle/Neon, grammY, Gemini y el sistema de autenticación deben poder sustituirse sin contaminar la UI.

### Alternativas consideradas

- Organizar todo únicamente por tipo de archivo.
- Permitir SQL y llamadas externas desde componentes client.
- Separar en microservicios antes de validar el producto.

## Decisión

El código se organizará por responsabilidades:

- app: rutas, layouts y handlers HTTP.
- components: presentación e interacción de usuario.
- modules: casos de uso y reglas de negocio por dominio.
- db: esquema, cliente y repositorios de persistencia.
- infrastructure: adaptadores para Neon, Telegram, Gemini y storage.
- security: autenticación, autorización, contexto de tenant y validaciones de acceso.
- shared: validación, errores, logging y utilidades transversales.

Las interfaces no acceden directamente a la base de datos. Los handlers validan la entrada, resuelven el actor y delegan en casos de uso. Las integraciones externas se encapsulan detrás de adaptadores.

## Consecuencias

- **Beneficio:** las reglas de negocio pueden probarse sin renderizar React.
- **Beneficio:** Telegram, Mini App y dashboards pueden reutilizar casos de uso.
- **Beneficio:** cambiar Gemini, storage o el proveedor de login no obliga a reescribir la UI.
- **Beneficio:** la futura extracción de servicios es más sencilla.
- **Coste o limitación:** hay más archivos y capas que en un prototipo rápido.
- **Impacto operativo:** se necesita disciplina para evitar imports que salten límites; algunos flujos cortos pueden parecer más verbosos.

### Disparador de reevaluación (Review Trigger)

- Si aparece una dependencia circular o un acceso directo de una interfaz a la base de datos o a un proveedor externo en un flujo de producción.
- Si se necesitan al menos dos despliegues independientes en un mismo mes por conflictos entre módulos.
- Si más de un equipo necesita ownership y releases independientes de un módulo concreto.

## Pendientes

- Extraer gradualmente casos de uso que aún viven en route handlers.
- Añadir reglas de lint o revisión que eviten dependencias entre capas.
