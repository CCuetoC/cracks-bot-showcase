# Pruebas de integración

Estas pruebas deben ejecutarse únicamente contra una rama Neon dedicada a pruebas, nunca contra producción. El repositorio ya separa la URL pooled de runtime (`DATABASE_URL`) de la URL directa para migraciones (`DATABASE_URL_UNPOOLED`).

## Preparación

1. Crear una rama Neon desde la rama de desarrollo.
2. Usar las credenciales de esa rama, nunca las de `.env.local` (Production), para migraciones y seed.
3. Ejecutar `pnpm db:migrate` y luego `pnpm db:seed`.
4. Si una prueba requiere Telegram, usar exclusivamente el bot QA y su webhook controlado. No cambiar el webhook del bot de Producción.

## Smoke test automatizado

El smoke test es de solo lectura y exige una URL de una rama Neon de prueba. Nunca uses la URL de Production.

Guarda `RUN_INTEGRATION_TESTS=true` e `INTEGRATION_DATABASE_URL` en `.env.integration.local` (archivo ignorado por Git). La URL debe corresponder a la rama Neon de prueba. En PowerShell:

```powershell
$env:INTEGRATION_ENV_FILE = ".env.integration.local"
pnpm test:integration
```

El test carga por defecto `.env.integration.local`, nunca `.env.local`, para evitar apuntar accidentalmente a Production.

Valida que exista el seed mínimo, que las migraciones `0008` y `0009` estén registradas, que `schedule_exceptions` exista y que las invitaciones Telegram puedan tener `email` nulo. No ejecuta Gemini, no sube archivos y no modifica datos.

## Casos mínimos

- crear dos academias y comprobar que sus consultas no mezclan atletas, cargos, sesiones ni vouchers;
- aceptar una invitación de guardian dos veces y mantener un único vínculo por hijo;
- aceptar una invitación de atleta adulto dos veces y conservar el mismo `athletes.user_id`;
- generar sesiones dos veces y comprobar que no se duplican;
- guardar asistencia dos veces y comprobar que se actualiza el mismo registro;
- enviar un voucher exacto y comprobar asignación atómica a un solo cargo;
- enviar una operación duplicada o un monto no coincidente y comprobar `needs_review`;
- aprobar dos comprobantes sintéticos en paralelo contra un mismo saldo, aprobar/reintentar el mismo recibo a la vez y confirmar que el saldo asignado no supera el cargo y que la auditoría conserva los tres importes;
- medir en QA la búsqueda canónica de operación con recibos sintéticos (`EXPLAIN ANALYZE`) y el tiempo de pared de las revisiones; la muestra sirve para observar, no fija un umbral ni autoriza añadir índices por sí sola;
- rechazar una revisión con un rol no autorizado y comprobar `403`.

La ejecución requiere credenciales y estado externo de Neon/Auth/Telegram; por eso no se ejecuta durante `next build` ni se simula con datos en memoria.
