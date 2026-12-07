---
version: alpha
name: Cracks-Bot
description: Sistema visual oscuro, técnico y deportivo para operar academias de formación desde Telegram y la web.
colors:
  background: "#091119"
  foreground: "#E7EEF2"
  ink: "#E7EEF2"
  muted: "#8D9CA5"
  subtle: "#61717A"
  surface: "#111C25"
  surface-raised: "#17242E"
  surface-soft: "#0E1820"
  line: "#263640"
  line-strong: "#3A4C58"
  lime: "#C6F36B"
  lime-soft: "#8FAF49"
  blue: "#76A9FF"
  amber: "#F4BD67"
  red: "#F38282"
typography:
  display:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: -0.03em
  heading:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.02em
  body:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.7
  label:
    fontFamily: "SFMono-Regular, Consolas, Liberation Mono, monospace"
    fontSize: 10px
    fontWeight: 500
    lineHeight: 1
    letterSpacing: 0.16em
rounded:
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  3xl: 32px
  4xl: 40px
components:
  button-primary:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.background}"
    rounded: "{rounded.md}"
    height: 44px
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.line}"
    rounded: "{rounded.md}"
    height: 44px
  card:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.line}"
    rounded: "{rounded.lg}"
  focus-ring:
    color: "{colors.lime}"
    width: 2px
    offset: 3px
---

# Cracks-Bot Design System

## Overview

Cracks-Bot debe sentirse como una herramienta operativa de alto ritmo: clara, confiable y deportiva sin parecer una app de apuestas ni una plantilla genérica de SaaS.

La dirección visual combina:

- una base oscura y sobria para uso prolongado en dashboard;
- verde lima como señal de acción, avance y estado saludable;
- azul como información, navegación y confianza;
- tipografía sans legible para contenido y monospace para etiquetas, estados y metadatos;
- capas tonales y bordes finos en lugar de sombras pesadas.

El portal de Telegram es mobile-first y directo. Los dashboards pueden ser más densos y amplios, pero deben conservar el mismo lenguaje visual.

## Brand assets

Los assets canónicos viven en `public/brand/` y forman un sistema responsive:

- `cracks-bot-mark.svg`: isotipo maestro con C modular y robot central.
- `cracks-bot-avatar.svg`: avatar completo para Telegram y superficies de marca.
- `cracks-bot-compact.svg`: versión reducida con visor.
- `cracks-bot-favicon.svg`: versión mínima con punto central para tamaños pequeños.
- `cracks-bot-wordmark.svg` y `cracks-bot-lockup.svg`: wordmark y combinación para usos externos.

No usar `CB` como monograma. El favicon puede simplificar el detalle del robot sin romper la identidad; esta adaptación por tamaño es intencional.

## Colors

Los valores normativos son los tokens del frontmatter y sus equivalentes CSS en `app/globals.css`.

- `background`: fondo principal de toda la aplicación.
- `surface-soft`: navegación lateral, fondos secundarios y contenedores de baja jerarquía.
- `surface`: tarjetas, paneles y superficies interactivas.
- `surface-raised`: hover, controles elevados y estados seleccionados.
- `line` / `line-strong`: separación estructural y foco de borde.
- `ink` / `foreground`: texto principal.
- `muted`: texto secundario legible.
- `subtle`: metadatos y etiquetas auxiliares.
- `lime`: acción primaria, éxito y estado activo.
- `blue`: información, navegación y seguridad.
- `amber`: advertencia o revisión pendiente.
- `red`: error, rechazo o acción destructiva.

No se deben inventar colores hexadecimales nuevos en componentes. Si un color falta, primero se agrega como token semántico y se actualiza este archivo.

## Typography

Arial es la fuente narrativa principal por disponibilidad y legibilidad en Telegram WebView y navegadores comunes. La fuente monospace se reserva para etiquetas de sistema, estados, fechas, identificadores y microcopy técnico.

- Los títulos deben ser compactos, con peso semibold y tracking ligeramente negativo.
- El cuerpo debe priorizar legibilidad sobre densidad; usar `muted` para descripciones.
- Las etiquetas técnicas van en mayúsculas, monospace y tracking amplio.
- No usar más de dos familias tipográficas en una misma superficie.

## Layout

El portal usa un ancho cómodo para móvil y una lectura vertical por bloques. El dashboard usa navegación lateral en escritorio y navegación colapsable en móvil.

- Aplicar mobile-first; aumentar columnas solo cuando el contenido lo justifique.
- Usar una escala de espaciado basada en múltiplos de 4px.
- Agrupar información relacionada dentro de tarjetas de `surface`.
- Mantener una jerarquía clara: encabezado, contexto, acción principal, contenido y estado.
- El fondo `pitch-lines` puede usarse como textura sutil, nunca como protagonista.
- Las tablas y colas operativas deben priorizar escaneo rápido sobre decoración.

## Elevation & Depth

La profundidad se comunica por capas tonales, bordes y contraste. El sistema evita sombras grandes y efectos de vidrio.

- `surface-soft` < `surface` < `surface-raised` expresa la jerarquía normal.
- Las sombras se reservan para overlays o elementos que realmente flotan.
- Los gradientes deben ser ambientales y muy sutiles, como `surface-glow`; no deben competir con el contenido.
- Los estados seleccionados combinan cambio tonal y borde, no solo color.

## Shapes

La forma es redondeada pero controlada: tarjetas y formularios usan radios medios/grandes; los controles pequeños usan radios medianos; los badges pueden ser completamente redondos.

- No mezclar esquinas muy angulares con tarjetas excesivamente redondeadas en la misma vista.
- Usar `rounded-lg` para tarjetas, `rounded-md` para controles y `rounded-full` para indicadores circulares.
- Los iconos deben vivir en contenedores proporcionales, sin adornos innecesarios.

## Components

### Buttons

- Primario: fondo `lime`, texto `background`, una acción principal por bloque.
- Secundario: `surface` o transparente con borde `line`.
- Informativo: puede usar `blue` para abrir navegación o mostrar una acción no destructiva.
- Disabled/loading: conservar estructura, reducir opacidad y mostrar actividad sin cambiar de tamaño.
- Todo botón debe tener foco visible con el token `focus-ring`.

### Cards y paneles

- Usar `surface` y borde `line`.
- Encabezado con label monospace, título breve y descripción opcional.
- No convertir cada fragmento de texto en una tarjeta: reservarlas para agrupaciones con significado.

### Forms

- Labels siempre visibles; no depender solo del placeholder.
- Inputs con `surface-soft`, borde `line` y foco `lime`.
- Los errores aparecen cerca del campo o acción que los produjo y usan `red`.
- Los uploads deben mostrar tipo, tamaño máximo, progreso/estado y resultado.

### Status, badges y feedback

- Saludable/verificado: `lime`.
- Información/Telegram verificado: `blue`.
- Pendiente/revisión: `amber`.
- Error/rechazo: `red`.
- El color nunca debe ser el único indicador: acompañar con texto o icono.

### Empty, loading y error states

Toda superficie conectada a datos debe definir los tres estados. El estado vacío debe explicar qué falta y cuál es la siguiente acción. No mostrar datos demo en producción para ocultar un error de autenticación o persistencia.

## Do's and Don'ts

### Do

- Mantener una estética oscura, técnica y deportiva.
- Usar los tokens semánticos existentes en vez de valores aislados.
- Diseñar primero el flujo móvil del portal y el escaneo rápido del dashboard.
- Mantener contraste WCAG AA y foco visible.
- Verificar estados normal, hover, focus, disabled, loading, empty y error.
- Revisar desktop y mobile antes de cerrar una superficie nueva.

### Don't

- No introducir paletas moradas, gradientes llamativos o glassmorphism sin una decisión explícita.
- No usar una tarjeta, badge o animación solo como decoración.
- No mezclar estilo de landing page con la interfaz operativa.
- No ocultar errores de autenticación mostrando nombres o datos ficticios.
- No hardcodear colores nuevos en JSX/Tailwind.
- No sacrificar legibilidad por densidad visual.
