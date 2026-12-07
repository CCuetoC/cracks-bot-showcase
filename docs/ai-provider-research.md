# Investigación de proveedores de visión para vouchers

- **Fecha:** 2026-09-16
- **Alcance:** comparación histórica de proveedores y validación de cuatro configuraciones candidatas para el MVP.
- **Regla:** ningún resultado del benchmark modifica pagos, cargos ni estados financieros.

> **Vigencia:** este documento conserva pruebas históricas y no sustituye la verificación operativa. El 2026-09-25, un voucher de Producción quedó en revisión manual porque la validación automática no estaba disponible. El 2026-09-27 se configuraron en Vercel Production los dos proveedores, modelos y claves Gemini; los modelos pasaron pruebas sintéticas locales de texto y visión con las credenciales destinadas a Production. Eso no verifica el recorrido completo ni la autoaplicación de un voucher real. Para el estado operativo actual, consulta [`project-status.md`](./project-status.md) y [`SPEC-0004`](./specs/0004-payment-voucher-verification.md). No copies credenciales ni asumas que un benchmark local habilita por sí solo el proveedor de Producción.

## Conclusión ejecutiva

**Decisión de producto (2026-09-25):** se aprueba Gemini 3.5 Flash Lite como
proveedor primario y Gemini 3.6 Flash como secundario para el consenso del MVP.
Ambos pasaron las pruebas registradas con vouchers y devolvieron JSON válido.
Esta aprobación selecciona el par recomendado. El 2026-09-27 se configuraron
sus credenciales en Vercel Production y ambos modelos pasaron un smoke sintético
de texto y visión. Aún falta verificar el consenso completo con un voucher nuevo
en el flujo de Producción; el último voucher real enviado permanece para revisión
manual y no se debe reprocesar para esta prueba.

Las configuraciones que se evaluaron históricamente no fallaron necesariamente por una ruta inexistente. El repositorio incluye adaptadores para Gemini 3.5, Gemini 3.6, Groq/Qwen y OpenRouter/Muse Spark; esto no significa que estén activos o disponibles en Producción. Los modelos descartados se conservan en este archivo únicamente como evidencia de auditoría:

- `503` significa indisponibilidad temporal o sobrecarga del proveedor. El código hace un único reintento de transporte para `408`, `500`, `502`, `503` y `504`.
- `429` significa límite de frecuencia, tokens, cuota o capacidad del plan. El código solo honra un `Retry-After` explícito y corto, como máximo una vez; sin ese encabezado devuelve el diagnóstico inmediatamente para no amplificar el límite.
- `401`, `403` y `404` se conservan como diagnósticos sanitizados para distinguir credenciales, permisos, modelo o endpoint incorrectos.

La habilitación completa todavía requiere una acción manual en cada consola: revisar límites, facturación y disponibilidad de los modelos. Ninguna modificación de código puede crear cuota para una cuenta.

## Candidatos evaluados y decisión vigente

La evaluación comparativa del 2026-09-16 cubrió estas cuatro configuraciones;
la aprobación vigente corresponde solo al par Gemini:

1. Gemini 3.5 Flash Lite como candidato primario.
2. Gemini 3.6 Flash como candidato secundario.
3. Qwen 3.8 27B hospedado por Groq.
4. Meta Muse Spark 1.3 hospedado por OpenRouter (alternativa evaluada, no seleccionada para el consenso aprobado).
Mistral Small 2603, GLM 5.3 Flash Free, NVIDIA Llama 3.2 Vision, NVIDIA
Nemotron y sus variantes quedan fuera de esta shortlist evaluada. Los cuatro
candidatos de la shortlist validaron los vouchers Yape y Plin usados en aquella
auditoría. El consenso previsto para producción es Gemini 3.5 + Gemini 3.6,
pero requiere credenciales y selección de ambos proveedores por ambiente; el
último test de Producción no confirmó que estuviera operativo. Groq/Qwen y Muse
Spark no pueden autoaprobar pagos por sí solos: siempre deben participar en el
consenso y en las reglas del servidor.

## Matriz de candidatos (las cuatro primeras filas son shortlist histórica; el resto es histórico)

| Candidato | Proveedor real | Modelo configurado | Contrato implementado | Funciona técnicamente | Funciona para nuestros propósitos | Restricciones actuales | Última evidencia |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Gemini 3.5 | Google Gemini API | `gemini-3.5-flash-lite` | SDK `@google/genai`, imagen inline, JSON estructurado | Sí | Aprobado como primario del consenso MVP | Configuración/disponibilidad de Producción aún no verificada | Voucher de muestra: correcto, monto 180, confianza 1.00 |
| Gemini 3.6 | Google Gemini API | `gemini-3.6-flash` | SDK `@google/genai`, schema JSON | Sí | Aprobado como secundario del consenso MVP | Configuración/disponibilidad de Producción aún no verificada | Voucher de muestra: correcto, monto 180, confianza 0.95 |
| Qwen 3.8 | Groq | `qwen/qwen3.8-27b` | Chat Completions compatible, imagen `image_url`, `max_completion_tokens`, `reasoning_effort=none` | Sí | Sí, candidato OCR | Disponibilidad visual variable; validar más vouchers | Voucher real: correcto, monto 180, confianza 0.95 |
| Muse Spark 1.3 | OpenRouter → Meta | `meta/muse-spark-1.3` | Endpoint OpenAI-compatible, imagen inline, JSON mode, reasoning controlado | Sí | Sí, candidato OCR | Modelo de pago; requiere reasoning y presupuesto suficiente | Voucher real: correcto, monto 180, confianza 0.97 |
| Mistral | Mistral AI | `mistral-small-2603` | Chat Completions, imagen `image_url` como data URL, `max_tokens`, JSON mode | Sí | Pendiente por cuota | `429` de cuenta/organización | Catálogo `200`; voucher real `429` |
| GLM 5.3 Flash | OrcaRouter → Z.ai/GLM | `z-ai/glm-5.3-flash-free` | Endpoint OpenAI-compatible, URL firmada privada, JSON mode | Sí | Pendiente por cuota | Free `429`; `orcarouter/auto` requiere créditos (`402`) | Catálogo válido; voucher real `429` |
| NVIDIA Llama 3.2 11B Vision | NVIDIA API Catalog | `meta/llama-3.2-11b-vision-instruct` (estable) | Endpoint OpenAI-compatible, imagen inline, `max_tokens`, JSON mode | Sí | No por ahora: falso negativo en voucher real | Identificó campos, pero devolvió `isVoucher:false`; no autoaplicar | Voucher real: monto 180 y operación detectados, clasificación incorrecta |
| NVIDIA Nemotron 3 Nano Omni 30B | NVIDIA API Catalog | `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` | Endpoint OpenAI-compatible, imagen inline, `max_tokens`, reasoning budget y JSON mode | Sí | Condicional; inconsistente entre vouchers | Capacidad intermitente y falso negativo Plin; requiere prompt/clasificación más robustos | Yape correcto 0.95; Plin leyó campos pero `isVoucher:false` |

**Cómo leer la tabla:** “funciona técnicamente” significa que la clave, el
modelo, el endpoint y el parser pueden completar una llamada válida. “Funciona
para nuestros propósitos” significa que es un candidato utilizable para OCR
de vouchers, sujeto a probar un voucher real y a que la cuenta tenga cuota.
Un `429`, `402` o `503` describe una restricción de disponibilidad o cuenta;
por sí solo no demuestra que el modelo sea incompatible.

### Verificación más reciente de credenciales y catálogo

El 2026-09-16 se repitió la comprobación con la red habilitada, sin imprimir
claves ni cuerpos de respuesta:

- Los tres catálogos autenticados respondieron `HTTP 200`.
- Los tres IDs configurados aparecen en sus respectivos catálogos.
- Groq/Qwen respondió al POST de texto con JSON válido.
- Mistral y OrcaRouter respondieron al POST de texto con `HTTP 429`.
- El catálogo de NVIDIA respondió `HTTP 200`; Llama y Nemotron aparecieron disponibles y se probaron en llamadas aisladas.

Esto confirma que las credenciales y los nombres de modelo son válidos. Los
dos `429` son límites de cuota/frecuencia/capacidad del plan, no un problema
del endpoint ni del parser del proyecto. No se cambia automáticamente Orca a
un modelo de pago porque eso podría generar cargos.

## Comparación con voucher real (2026-09-16)

Se envió `Voucher Yape.jpg` a los siete candidatos seleccionados usando el
mismo prompt, monto declarado de 180 PEN y medio Yape. La salida del runner se
redactó para no registrar nombres, celulares ni números de operación.

| Modelo | Resultado | Datos extraídos | Confianza | Lectura para Cracks-Bot |
| --- | --- | --- | --- | --- |
| Gemini 3.5 Flash Lite | Voucher válido | 180 PEN; fecha correcta; operación y destinatario detectados | 1.00 | Apto como primario de prueba |
| Gemini 3.6 Flash | Voucher válido | 180 PEN; fecha correcta; operación y destinatario detectados | 0.95 | Apto como secundario de prueba |
| Groq/Qwen 3.8 | Voucher válido | 180 PEN; fecha correcta; operación, destinatario y remitente detectados | 0.95 | Candidato viable; repetir con más vouchers |
| Mistral Small 2603 | Sin resultado | — | — | No evaluable en esta corrida por `HTTP 429` |
| GLM 5.3 Flash Free | Sin resultado | — | — | No evaluable en esta corrida por `HTTP 429` |
| NVIDIA Llama 3.2 11B Vision | Falso negativo | Leyó monto 180, fecha y operación, pero devolvió `isVoucher:false` | 0.75 | No apto para autoaprobación actualmente |
| NVIDIA Nemotron 3 Nano Omni 30B | Timeout | No entregó resultado dentro del timeout controlado | — | No apto para este flujo hasta ajustar latencia |

### Reprueba con voucher Plin (2026-09-16)

Se envió `Voucher Plin.jpeg` a los cinco modelos de la shortlist, con monto
declarado de 40 PEN y medio Plin. La salida se registró de forma redactada,
sin nombre, teléfono ni código de operación.

| Modelo | Resultado | Datos extraídos | Confianza | Lectura para Cracks-Bot |
| --- | --- | --- | --- | --- |
| Gemini 3.5 Flash Lite | Voucher válido | 40 PEN; fecha y operación detectadas | 1.00 | Apto para esta muestra |
| Gemini 3.6 Flash | Voucher válido | 40 PEN; fecha y operación detectadas | 1.00 | Apto para esta muestra |
| Groq/Qwen 3.8 | Voucher válido | 40 PEN; fecha y operación detectadas | 0.95 | Apto para esta muestra |
| Meta Muse Spark 1.3 | Voucher válido | 40 PEN; fecha y operación detectadas | 0.95 | Apto para esta muestra |
| NVIDIA Nemotron 3 Nano Omni 30B | Falso negativo | Leyó monto, fecha y operación, pero devolvió `isVoucher:false` | 0.96 | No autoaplicar hasta corregir clasificación |

La segunda muestra reduce la confianza en Nemotron para producción: extrae
señales útiles, pero la clasificación no es consistente entre Yape y Plin.
Los otros cuatro candidatos validaron ambos vouchers.

## Investigación de incidentes recientes (2026-08-16 a 2026-09-16)

Se revisaron documentación de los proveedores y reportes publicados durante
los últimos treinta días. Los reportes de foros y GitHub se tratan como
evidencia anecdótica de cuentas concretas; no sustituyen la respuesta del
endpoint ni la política oficial del proveedor.

### Mistral: el bloqueo es de cuenta/organización, no de imagen

La prueba aislada de texto, sin voucher ni imagen, devolvió `HTTP 429`,
`code=1300` y `type=rate_limited`. Esto descarta que el cuerpo multimodal, el
parser JSON o el tamaño de `Voucher Yape.jpg` sean la causa inmediata.

La documentación oficial de Mistral explica que los límites se aplican a la
organización y pueden ser de solicitudes por segundo/concurrencia, tokens por
minuto o consumo mensual; el modo gratuito tiene los límites más bajos. La
misma documentación indica que los créditos prepagados, por sí solos, no
suben el tier, y que para automatización se debe usar una API key de Studio/
pay-as-you-go, no una credencial destinada a Vibe.

Durante septiembre también se observan reportes de usuarios que reciben
`429` en `mistral-small-2603` y otros modelos gratuitos, mientras que algunas
cuentas sí logran invocar variantes Ministral. Otro reporte indica que el
cambio a pay-as-you-go resolvió el acceso. Son señales consistentes con
habilitación por cuenta, modelo y tier, no con un modelo globalmente roto.

**Diagnóstico:** Mistral está técnicamente integrado, pero la organización o
la key actual no tiene capacidad disponible para este modelo. La siguiente
prueba debe ser serial y con pocos tokens: revisar límites/tipo de key y
probar `ministral-14b-2512`. Si también devuelve `429`, el bloqueo es de
organización o tier; si responde `200`, es específico del modelo gratuito.

Fuentes revisadas:

- [Límites oficiales de Mistral](https://help.mistral.ai/en/articles/698531-why-am-i-hitting-api-rate-limits-and-how-do-i-increase-them)
- [Reporte reciente de la comunidad sobre el API gratuito de Mistral](https://www.reddit.com/r/MistralAI/comments/1w6uhtw/why_is_the_free_api_no_longer_working/)

### GLM: OrcaRouter está rechazando el acceso gratuito de esta cuenta

La prueba textual directa contra OrcaRouter devolvió `HTTP 429` con el código
`free_rate_limited` y un motivo explícito: los modelos gratuitos todavía no
están disponibles para este workspace; el owner debe vincular un GitHub con
antigüedad suficiente o agregar créditos para usar acceso pagado.

Esto hace muy improbable que el problema sea el nombre de `z-ai/glm-5.3-flash-free`,
el endpoint compatible con OpenAI, el formato de la imagen o el prompt. El
catálogo puede mostrar el modelo y aun así el workspace no tener derecho a
ejecutarlo. La propia ficha de OrcaRouter describe topes conservadores para el
free tier y mayor capacidad en los tiers pagados.

Un proyecto comunitario que hizo probes en vivo el 8 de septiembre reportó la
misma restricción en dos cuentas, mientras que otras cuentas sí consiguieron
respuestas de modelos gratuitos; también advierte que la cuota gratuita puede
ser compartida y agotarse.

**Diagnóstico:** GLM no está fallando por integración. La cuenta está
feature-gated/rate-limited. La acción sin costo es vincular un GitHub elegible
desde el perfil del owner y repetir una llamada aislada. Cambiar a
`z-ai/glm-5.3-flash` implica acceso pagado y no se debe hacer automáticamente
porque podría generar cargos.

Fuentes revisadas:

- [Ficha oficial de GLM 5.3 Flash en OrcaRouter](https://www.orcarouter.ai/models/glm-5.3-flash)
- [Probe comunitario en vivo de cuentas OrcaRouter](https://github.com/FreePeak/onegw/blob/master/docs/PRD.md)
- [Inventario comunitario de modelos gratuitos y sus límites](https://github.com/peter123023/awesome-free-llm-api/blob/main/README.md)

### NVIDIA: son dos problemas diferentes

**Llama 3.2 11B Vision.** El endpoint respondió `HTTP 200` y extrajo monto,
fecha y operación del voucher, pero devolvió `isVoucher=false`. Por tanto no
es un fallo de credencial ni de transporte: es un falso negativo semántico.
La ficha oficial de Llama indica que la combinación imagen + texto tiene
soporte lingüístico en inglés, mientras que el voucher y el prompt de esta
prueba están en español. Esa incompatibilidad es una hipótesis técnica fuerte
y debe comprobarse con un prompt de control bilingüe/inglés antes de descartar
el modelo definitivamente. Aunque lea campos, no se debe autoaprobar con esa
clasificación.

**Nemotron 3 Nano Omni.** La ficha oficial confirma soporte multimodal y OCR,
pero también indica soporte principal en inglés y razonamiento activado por
defecto. Su ejemplo oficial de imagen desactiva el razonamiento mediante
`chat_template_kwargs.enable_thinking=false` y limita la salida a 1024 tokens.
El adaptador actual no envía ese parámetro y la prueba del voucher agotó el
timeout de 45 segundos; las pruebas de texto y visión sintética sí devolvieron
`HTTP 200`. Esto apunta a una combinación de razonamiento innecesario,
prompt en español y latencia del endpoint, pero un solo timeout no permite
separar completamente el comportamiento del modelo de la capacidad del
servicio.

Además, durante septiembre usuarios del foro de NVIDIA reportaron `429`,
tiempos hasta el primer token muy altos, respuestas colgadas y disponibilidad
inconsistente en varios modelos del API Catalog incluso con poco tráfico.
Ese contexto hace plausible una causa de capacidad compartida, pero no
explica por sí solo el falso negativo de Llama.

**Diagnóstico:** Llama está disponible pero no es seguro para este OCR en
español con su prompt actual; Nemotron es un candidato válido de investigación
pero necesita una prueba controlada sin thinking, con prompt bilingüe y mayor
timeout antes de promoverlo.

Fuentes revisadas:

- [Ficha oficial de Llama 3.2 11B Vision](https://build.nvidia.com/meta/llama-3.2-11b-vision-instruct/modelcard)
- [Ficha oficial de Nemotron 3 Nano Omni](https://build.nvidia.com/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning/modelcard)
- [Reporte reciente de inestabilidad en NVIDIA API Catalog](https://forums.developer.nvidia.com/t/persistent-nvidia-nim-api-instability-across-multiple-models-429-errors-timeouts-extremely-slow-responses-and-hanging-requests-despite-low-reques/382835)
- [Reporte de usuarios sobre errores 429 en NVIDIA API](https://forums.developer.nvidia.com/t/api-error-429-help/376113)

### Prueba adicional: Nemotron 3 Ultra por NVIDIA y OpenRouter

El 2026-09-16 se probaron los dos endpoints configurados actualmente. No son
dos modelos distintos: tanto `NVIDIA_MODEL` como `OPENROUTER_MODEL` apuntan a
`nvidia/nemotron-3-ultra-550b-a55b:free`; la comparación es entre el endpoint
directo de NVIDIA y la ruta de OpenRouter.

- **NVIDIA directo:** texto e imagen devolvieron `HTTP 404`. El identificador
  con sufijo `:free` es de OpenRouter y no es un ID válido para el endpoint
  `integrate.api.nvidia.com`.
- **OpenRouter, texto:** devolvió `HTTP 404` desde el proveedor upstream de
  NVIDIA indicando que la función publicada no fue encontrada. Esto es una
  indisponibilidad/ruta rota del upstream, no un error de JSON del runner.
- **OpenRouter, imagen sintética:** devolvió `HTTP 404` indicando que no hay
  endpoints que acepten entrada de imagen para ese modelo.

La ficha actual de OpenRouter clasifica Nemotron 3 Ultra como modelo de texto,
indica que no soporta `response_format` y advierte que los endpoints gratuitos
están sujetos a límites y disponibilidad. Por ello no debe usarse para OCR de
vouchers. Si se desea probarlo como modelo de texto, debe quedar separado de la
configuración NVIDIA y manejar salida libre sin depender de JSON mode; para
visión hay que elegir un modelo que declare explícitamente modalidad de imagen.

Fuente primaria:

- [Nemotron 3 Ultra (free) en OpenRouter](https://openrouter.ai/nvidia/nemotron-3-ultra-550b-a55b%3Afree)

### Prueba del 2026-09-16: Meta Muse Spark 1.3 en OpenRouter

El 2026-09-16 se detectó `OPENROUTER_MODEL=meta/muse-spark-1.3` y se
ejecutaron dos llamadas mínimas iniciales: una de texto y otra con una imagen
sintética. Ambas fueron rechazadas por OpenRouter antes de llegar a la
inferencia, con `HTTP 403`, porque la cuenta requería completar la confirmación
de edad 18+ en `https://openrouter.ai/settings/preferences`. Después de
confirmarla, ambas pruebas devolvieron `HTTP 200` y JSON válido.

El modelo sí es un candidato técnicamente interesante para vouchers: su ficha
lo describe como multimodal, acepta imágenes y soporta salida estructurada.
La prueba con solo 128 tokens produjo una respuesta `200` sin contenido útil;
al intentar desactivar el razonamiento, OpenRouter respondió que es obligatorio
para este endpoint. La configuración controlada que sí funcionó fue
`reasoning: { effort: "low", exclude: true }` con
`max_completion_tokens: 1200`, `stream: false` y JSON mode. La ficha también
indica que es un modelo de pago. Con esa configuración, el voucher real
devolvió voucher válido, monto 180 PEN, fecha correcta, operación presente y
confianza 0.97.

**Estado:** acceso habilitado; transporte, imagen sintética y JSON estructurado
funcionan. El OCR del voucher real funciona en la muestra de prueba; repetir
con más comprobantes antes de promoverlo a producción.

Fuente primaria:

- [Meta Muse Spark 1.3 en OpenRouter](https://openrouter.ai/meta/muse-spark-1.3)

### Retest de Nemotron con el payload oficial de NVIDIA

El 2026-09-16 se probó el payload oficial compartido para
`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`: imagen pública por URL,
`temperature=0.6`, `top_p=0.95`, `reasoning_budget=16384`,
`max_tokens=65536` y `stream=false`. NVIDIA respondió `HTTP 503` con
`ResourceExhausted: Worker local total request limit reached (16/16)`.

La respuesta demuestra una restricción de capacidad/cuota del endpoint en ese
momento, no un problema de la key, del modelo, del JSON ni del formato de
imagen. No se repitió inmediatamente para evitar amplificar el límite.

El payload confirma que Nemotron requiere una configuración específica de
razonamiento. Para Cracks-Bot no se copiará literalmente `max_tokens=65536`:
el OCR de un voucher necesita una salida corta y un presupuesto controlado.
Después de esperar unos minutos, se hicieron dos reintentos seriales con la
misma imagen pública y un presupuesto reducido (`max_tokens=4096`,
`reasoning_budget=1024`). Ambos devolvieron `HTTP 200` en 6.1 y 7.7 segundos y
describieron correctamente la imagen. La evidencia confirma que `16/16` era
saturación temporal del pool de workers, no una cuota fija de dieciséis
solicitudes por minuto ni dieciséis solicitudes enviadas por Cracks-Bot.

La prueba del voucher real con el adaptador actual se completó después de que
el pool liberó capacidad: devolvió voucher válido, monto 180 PEN, fecha
correcta, operación presente y confianza 0.95. La configuración debe conservar
un `reasoning_budget` acotado, timeout ampliado y salida estructurada validada
por el servidor.

### Plan de retest seguro

1. Ejecutar cada proveedor por separado, no los siete en paralelo, con una
   solicitud de texto mínima y una sola prueba de voucher anonimizado.
2. Mistral: verificar tipo de key y límites organizacionales; probar
   `ministral-14b-2512` antes de cambiar el modelo de producción.
3. OrcaRouter: vincular un GitHub elegible y reintentar el modelo gratuito;
   solicitar aprobación explícita antes de consumir créditos.
4. NVIDIA Llama: repetir con instrucciones en inglés/bilingües y mantener
   `isVoucher=false` como resultado no aprobable.
5. NVIDIA Nemotron: probar `enable_thinking=false`, `top_k=1`, salida de
   1024 tokens y timeout ampliado, registrando solo estado, latencia y campos
   no sensibles.

La ejecución paralela del benchmark puede contribuir a alcanzar límites, pero
no es la causa raíz de Mistral ni OrcaRouter: ambos reprodujeron el error en
pruebas textuales aisladas. Ninguna de estas pruebas modifica pagos, cargos ni
la configuración activa de producción.

## Hallazgos por proveedor

### Google Gemini

La configuración predeterminada del código usa `gemini-3.5-flash-lite`; `gemini-3.6-flash` es un modelo secundario evaluado. Ambos respondieron con JSON válido en las pruebas fechadas en este documento. `gemini-3.8-flash` fue evaluado por separado y devolvió `503`; quedó fuera de la shortlist en esa fecha. Esto no confirma la configuración ni disponibilidad actual de Producción. Para los modelos que soportan thinking, el adaptador usa `low` porque extraer campos de un voucher no necesita razonamiento largo. La respuesta solicita `application/json` y `responseSchema`, además del prompt, para reducir salidas imposibles de parsear.

La cuota de Gemini se mide por proyecto y contempla RPM, TPM y RPD; dos API keys del mismo proyecto no duplican la cuota. El `503` observado no demuestra que la key esté agotada: debe revisarse el estado del servicio y repetirse la prueba más tarde.

Para descartar un error específico del runner se ejecutaron, con la misma key secundaria y texto puro, las variantes `gemini-3.5-flash-lite`, `gemini-3.6-flash`, `gemini-3.7-flash` y `gemini-3.8-flash`. Las dos primeras devolvieron JSON válido y las dos últimas `503`. El resultado descarta un fallo general del script o de la credencial; mantiene como hipótesis la disponibilidad/capacidad de las variantes nuevas. Estos modelos fueron overrides temporales y no modificaron la configuración de producción.

Fuentes primarias:

- [Catálogo de modelos Gemini](https://ai.google.dev/gemini-api/docs/models)
- [Guía de Gemini 3.8 Flash](https://ai.google.dev/gemini-api/docs/latest-model?hl=en)
- [Límites de cuota Gemini](https://ai.google.dev/gemini-api/docs/rate-limits)
- [Errores de la API Gemini](https://ai.google.dev/gemini-api/docs/api-errors)

### Groq con Qwen

Qwen no se conecta directamente a una API de Qwen en este proyecto: se consume como modelo hospedado por Groq. Por eso la key correcta es `GROQ_API_KEY` y el modelo correcto es `GROQ_MODEL=qwen/qwen3.8-27b`.

El endpoint, el formato de imagen y `max_completion_tokens` coinciden con la documentación de Groq. Se añadió `reasoning_effort=none`, apropiado para el modo instruct de este modelo y más predecible para OCR. El catálogo autenticó la combinación key/modelo; el `503` debe repetirse cuando el servicio esté disponible.

Fuentes primarias:

- [Vision en Groq](https://console.groq.com/docs/vision)
- [Ficha oficial de Qwen 3.8 27B en Groq](https://console.groq.com/docs/model/qwen/qwen3.8-27b)
- [Límites de Groq](https://console.groq.com/docs/rate-limits)

### Mistral

La ruta de visión de Mistral acepta la imagen como data URL en `image_url` y usa `max_tokens`; ambos detalles están cubiertos por el adaptador. El nombre `mistral-small-2603` fue confirmado en el catálogo disponible para la key usada en la auditoría.

El `429` se debe resolver en Mistral Studio: usar una key de tipo Studio API para automatización, revisar los límites de la organización y habilitar el plan/facturación correspondiente si se necesita más capacidad. La prueba textual aislada reprodujo el límite, por lo que no es un problema de formato de imagen. No se debe reemplazar la key por una credencial de Vibe.

Fuentes primarias:

- [Vision en Mistral](https://docs.mistral.ai/studio/conversations/vision)
- [Por qué Mistral devuelve límites y cómo aumentarlos](https://help.mistral.ai/en/articles/698531-why-am-i-hitting-api-rate-limits-and-how-do-i-increase-them)

### OrcaRouter con GLM

OrcaRouter provee un endpoint compatible con OpenAI y una key por workspace. El modelo gratuito configurado es multimodal y acepta imágenes, pero la prueba textual devolvió `429`, consistente con una ruta gratuita limitada. La ruta `orcarouter/auto` devolvió `402`, por lo que no debe usarse sin confirmar saldo/créditos. En el flujo real de pagos, el adaptador de OrcaRouter prefiere una URL firmada temporal de Neon Object Storage; en el benchmark local, cuando no hay URL, usa una data URL Base64.

La acción sin costo es esperar y volver a probar. La alternativa técnica es `z-ai/glm-5.3-flash`, que puede requerir saldo y generar costo; por seguridad financiera no se cambia el valor por defecto automáticamente. Si se elige esa alternativa, solo hay que cambiar `ORCA_MODEL` en el ambiente correspondiente.

Fuentes primarias:

- [Introducción oficial de OrcaRouter](https://docs.orcarouter.ai/introduction)
- [Soporte de OrcaRouter y límites por workspace](https://www.orcarouter.ai/support)
- [Modelo GLM 5.3 Flash gratuito](https://www.orcarouter.ai/models/z-ai/glm-5.3-flash-free)
- [Modelo GLM 5.3 Flash de pago](https://www.orcarouter.ai/models/z-ai/glm-5.3-flash)

### NVIDIA API Catalog con VLM

NVIDIA expone modelos del API Catalog mediante un endpoint compatible con
OpenAI. El catálogo autenticado de esta cuenta devolvió 82 modelos y confirmó
`meta/llama-3.2-11b-vision-instruct`, que acepta texto e imagen. Esa variante se
mantiene como configuración estable porque ya respondió correctamente y es
liviana para el primer smoke test.

La investigación del catálogo también encontró el modelo multimodal más
reciente de los candidatos observados: `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`,
publicado el 2026-04-28. Soporta imagen, video, audio, texto y OCR, pero es más
grande y su ficha indica soporte lingüístico principal en inglés.

Se hizo una prueba aislada temporal de Nemotron el 2026-09-16: texto `HTTP 200`
con JSON válido y visión sintética `HTTP 200` con JSON válido, identificando
correctamente que la imagen no era un comprobante. Sobre el voucher real no
entregó respuesta dentro del timeout controlado. Después de la prueba se
restauró `NVIDIA_MODEL` al Llama 3.2 11B.

Llama sí devolvió campos legibles del voucher real, pero clasificó el documento
como `isVoucher:false`; por ello tampoco se considera apto para autoaprobación.
NVIDIA queda como candidato de benchmark y no altera el consenso de pagos.

Fuentes primarias:

- [Entrada multimodal para NIM](https://docs.nvidia.com/nim/large-language-models/latest/advanced-use-cases/multimodal-input.html)
- [API Catalog Quickstart](https://docs.api.nvidia.com/nim/docs/api-quickstart)
- [Catálogo de modelos NVIDIA](https://build.nvidia.com/models?q=llama)

## Cambios aplicados al adaptador

- Gemini usa salida JSON estructurada mediante `responseMimeType` y `responseSchema`.
- Gemini 3.8 usa `ThinkingLevel.LOW`; no se envían parámetros de muestreo incompatibles.
- Groq/Qwen usa `max_completion_tokens` y `reasoning_effort=none`.
- Groq y OpenRouter reintentan una sola vez los errores HTTP transitorios 5xx/408.
- OpenRouter recibe una URL firmada privada temporal cuando el voucher proviene del flujo persistente de pagos.
- Los `429` se devuelven inmediatamente salvo que el proveedor indique un `Retry-After` explícito y corto; en ese caso se hace un único reintento acotado.
- Los diagnósticos no incluyen cuerpos de respuesta, API keys, imágenes ni datos del voucher.
- El benchmark estándar ejecuta cuatro configuraciones activas en paralelo. Ningún benchmark participa en decisiones de pago.

## Checklist manual para habilitar el benchmark

1. Mantener las credenciales activas solo en Vercel/`.env.local` ignorado y no compartir cURLs con el header `Authorization`.
2. En Google AI Studio, verificar que la key de `GEMINI_API_KEY` puede invocar `gemini-3.5-flash-lite` y que la key de `GEMINI_SECONDARY_API_KEY` puede invocar `gemini-3.6-flash`.
3. En Groq, verificar que la key de `GROQ_API_KEY` tenga disponible `qwen/qwen3.8-27b`.
4. En OpenRouter, verificar que `OPENROUTER_API_KEY` tenga disponible `meta/muse-spark-1.3` y conservar `OPENROUTER_API_URL` apuntando a `https://openrouter.ai/api/v1`.
5. Para comparar proveedores, ejecutar localmente `pnpm ai:benchmark -- ./ruta/al/voucher-anonimizado.jpg 180 yape` con credenciales de prueba y una imagen anonimizada. El runner no requiere publicar una aplicación ni conectarse a datos financieros de Producción. No se requieren los cuatro proveedores para el flujo de negocio: Producción necesita solo la pareja primaria/secundaria aprobada.
6. Repetir con vouchers anonimizados de Yape y Plin. No cargar credenciales de benchmark en Producción ni hacer pruebas con pagos reales. El smoke test sintético solo verifica transporte, catálogo y parsing.

Para separar un problema de texto de un problema de visión se puede ejecutar `pnpm ai:text-benchmark`; acepta el mismo grupo de credenciales, envía solo texto y reporta únicamente proveedor, modelo, estado, validez JSON y una vista previa corta de la respuesta. `--skip-openrouter` permite excluir OpenRouter temporalmente y `--only=openrouter --model=meta/muse-spark-1.3` permite probar su ruta de forma aislada.

## Criterio de “habilitado”

Un candidato se considera habilitado cuando devuelve JSON válido con una imagen de voucher anonimizada en el runner de prueba, con diagnóstico `ok`, sin exponer secretos y con latencia/cuota aceptables. La existencia de la variable en Vercel o la respuesta del catálogo por sí sola no prueba OCR operativo.
