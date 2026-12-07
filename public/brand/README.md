# Cracks-Bot brand assets

Los assets canónicos de marca viven aquí y usan los tokens definidos en
`DESIGN.md`.

- `cracks-bot-mark.svg`: isotipo maestro sobre fondo transparente.
- `cracks-bot-avatar.svg`: isotipo completo para Telegram y avatares.
- `cracks-bot-avatar.png`: copia raster lista para subir como avatar de Telegram/BotFather.
- `cracks-bot-og.jpg`: imagen Open Graph cuadrada del avatar, optimizada por debajo de 600 KB para previews al compartir enlaces; conserva un margen mínimo de 24 px y no sustituye el avatar original. `app/layout.tsx` la declara como metadata compartida, incluida la ruta `/login`; el preview de WhatsApp en Producción se confirmó compartiendo el enlace de acceso el 2026-09-25. Los clientes de mensajería pueden mantener previews anteriores en caché.
- `cracks-bot-og.png`: fuente raster original del recorte; se conserva, pero no se usa directamente en previews porque supera el límite de tamaño de WhatsApp.
- `cracks-bot-compact.svg`: isotipo reducido con visor para espacios pequeños.
- `cracks-bot-favicon.svg`: C modular con punto central para 16–32 px.
- `cracks-bot-wordmark.svg`: wordmark `Cracks-Bot` sin fondo.
- `cracks-bot-lockup.svg`: isotipo y wordmark combinados.

La marca no usa el monograma `CB` como símbolo. El favicon y el avatar son
variantes responsive del mismo sistema, no marcas distintas.
