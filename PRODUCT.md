# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Grupos de amigos, parejas y roommates en viajes o gastos cotidianos compartidos, especialmente cuando combinan pagos inmediatos (efectivo, débito, transferencia, Pix, billeteras virtuales) con tarjeta de crédito y múltiples monedas.

## Product Purpose

PWA colaborativa mobile-first de gastos grupales inspirada en Tricount. Permite registrar, dividir y liquidar gastos en tiempo real y offline-first para responder en menos de 3 segundos dos preguntas: *¿cuánto debo pagar ya?* y *¿cuánto puede esperar al resumen de la tarjeta?*

## Positioning

Protege la **liquidez real** del grupo separando automáticamente cada movimiento entre pagos inmediatos (`Pagar ya`) y pagos diferidos con tarjeta de crédito (`Crédito / después`), **sin obligar a cargar fechas de cierre ni vencimiento de tarjetas**. Funciona sin cuentas ni contraseñas (acceso por link aleatorio de 12 caracteres y Firebase Anonymous Auth) sobre infraestructura de costo \$0 (Firebase Spark).

## Operating Context

- **Entorno principal:** Móvil con una sola mano (PWA instalable en iOS/Android, uso frecuente en viajes con conectividad intermitente).
- **Flujo de grupo:** Creación de sala y compartido por URL (`groups/{groupId}`); identificación rápida mediante selector `"Soy [Nombre]"` persistido en `localStorage`.
- **Herramientas complementarias:** Exportación de resúmenes escaneables para WhatsApp y exportación CSV compatible con Excel en español (RFC-4180 con BOM UTF-8).
- **Stack existente:** React 19, TypeScript, Vite, Tailwind CSS v4, `vite-plugin-pwa`, Firebase (Firestore con `persistentLocalCache`, Anonymous Auth, Hosting), Zod y Vitest.

## Capabilities and Constraints

- **Modelo de liquidez (2 niveles):** `IMMEDIATE` (**Pagar ya**) y `DEFERRED` (**Crédito / después**). Las tarjetas se modelan solo por nombre/banco, sin fechas de cierre ni vencimiento.
- **Matemática financiera estricta:** Todos los montos se calculan en *minor units* (enteros en centavos) con prorrateo determinista (*Largest Remainder*) para que los balances cierren siempre en `0` tanto por tramo como en el total global.
- **Multimoneda flexible:** Moneda base editable, tabla de cotizaciones del grupo y override manual por gasto; `originalAmountMinor` y `originalCurrency` son inmutables.
- **Tipos de movimiento:** `EXPENSE` (1 o múltiples pagadores; modos `EQUAL`, `EXACT`, `PERCENT`, `SHARES`), `TRANSFER` (`IMMEDIATE`, `DEFERRED` o `AUTO`, sin sumar al gasto total) e `INCOME` (reintegros/descuentos/fondo común).
- **Tickets y auditoría:** Fotos comprimidas en cliente (`<= 800px`, `< 150 KB`) en subcolección separada con carga lazy; borrado lógico (`deletedAt`, `deletedBy`) y `auditLogs` append-only.
- **Offline-first y costo \$0:** Sin enumeración de salas (`allow list: if false;`), sin registro con email ni backend pago.
- **Terminología visible (cero jerga técnica):**
  - `IMMEDIATE` → **Pagar ya** (indicador 🔴)
  - `DEFERRED` → **Crédito / después** (indicador 🟢)
  - `BY_LIQUIDITY` → **Por liquidez**
  - `GLOBAL` → **Global simplificado**
  - `UNIFIED` → **Unificar en [Moneda]**
  - `BY_CURRENCY` → **Separar por moneda**

## Brand Commitments

- **Nombre:** `Moroso`.
- **Idioma y voz:** Interfaz solo en español neutro/LATAM, lenguaje directo, cotidiano y libre de jerga contable o nombres internos de enums.

## Evidence on Hand

- Especificación de producto en [`docs/PRD.md`](docs/PRD.md).
- Implementación visual y funcional existente en `src/` (PWA React + Vite + Tailwind v4 + Firebase).
- Sin `DESIGN.md` documentado aún.

## Product Principles

1. **Liquidez visible en menos de 3 segundos:** Priorizar siempre la separación clara entre **Pagar ya** y **Crédito / después** frente a cualquier adorno o métrica secundaria.
2. **Regla de 3 toques para el caso común:** El 80% de los gastos se carga como `+` → monto + título → Guardar, con defaults inteligentes ("Yo", último medio usado, dividido entre "Todos" en partes iguales).
3. **Divulgación progresiva:** Moneda alternativa, múltiples pagadores, modos de reparto avanzados, notas y foto de ticket permanecen colapsados hasta que el usuario los necesita.
4. **Cero fricción, cero jerga:** Sin registro ni contraseñas, y sin mostrar enums ni tecnicismos contables en la interfaz.
5. **Exactitud e inmutabilidad:** Feedback optimista offline-first respaldado por aritmética en *minor units*, cierre exacto en `0` y preservación de la moneda/monto original.

## Accessibility & Inclusion

- **Estándar objetivo:** WCAG AA en contraste de texto y montos (modos Light y Dark nativos).
- **Ergonomía táctil:** Áreas táctiles mínimas de `44px × 44px` en todos los botones, chips, switches y filas interactivas, con respeto estricto a `env(safe-area-inset-top)` y `env(safe-area-inset-bottom)` en modo PWA standalone.

---

# Dirección de Diseño existente (`Moroso`)

## 1. Estética general
- **Principio:** *Utilitarian / Quiet* — una herramienta financiera cotidiana, sobria y confiable que deja respirar los números.
- **Sin decoración innecesaria:** Cero gradientes llamativos, cero ilustraciones de relleno, cero gráficos complejos. Cada píxel debe ayudar a responder dos preguntas en menos de 3 segundos: *¿cuánto debo pagar ya?* y *¿cuánto puede esperar al resumen de la tarjeta?*

## 2. Ergonomía Mobile-First
- **Operable con una sola mano:** Controles primarios (navegación, FAB `+`, botón de guardar, selector rápido de pagador) en el tercio inferior de la pantalla.
- **Navegación inferior fija:** Exactamente 3 tabs (`Gastos | Balances | Ajustes`) + botón flotante `+` accesible con el pulgar.
- **Áreas táctiles:** Mínimo `44px × 44px` en todos los botones, chips, switches y filas interactivas.
- **Safe areas:** Respeto estricto de `env(safe-area-inset-bottom)` y `env(safe-area-inset-top)` en modo PWA standalone.

## 3. Tipografía y Números
- **Claridad numérica absoluta:** Aplicar `font-variant-numeric: tabular-nums` (`tabular-nums`) a **todos** los importes, balances, porcentajes, tasas y totales para alinear columnas y evitar saltos visuales.
- **Jerarquía limpia:**
  - Montos principales: peso semibold/bold, tamaño generoso, signo explícito (`+` / `-`) en balances.
  - Metadatos (fecha, medio de pago, moneda original): texto secundario discreto y legible.
- **Calculadora integrada en el campo de monto:** Permite escribir sumas y divisiones rápidas sin cambiar de app.

## 4. Lenguaje visible (cero jerga técnica)
- Nunca mostrar nombres internos de enums ni términos contables pesados en la interfaz.
- Usar siempre etiquetas humanas y directas:
  - `IMMEDIATE` → **Pagar ya** (indicador 🔴)
  - `DEFERRED` → **Crédito / después** (indicador 🟢)
  - `BY_LIQUIDITY` → **Por liquidez**
  - `GLOBAL` → **Global simplificado**
  - `UNIFIED` → **Unificar en [Moneda]**
  - `BY_CURRENCY` → **Separar por moneda**

## 5. Color, Contraste y Modos
- **Light y Dark mode nativos** con contraste alto (AA/AAA en textos y montos).
- **Uso semántico del color:**
  - Rojo suave / coral para **Pagar ya** y saldos negativos (deuda).
  - Verde esmeralda / salvia para **Crédito / después** y saldos positivos (a favor).
  - Neutros sobrios para fondos, bordes sutiles y superficies elevadas.
- Evitar saturación excesiva: usar tintes suaves en fondos de badges y texto de alto contraste encima.

## 6. Ritmo de interacción
- **Regla de 3 toques** para el 80% de los gastos: `+` → monto + título → Guardar.
- **Divulgación progresiva:** Moneda alternativa, múltiples pagadores, modos de reparto avanzados, notas y foto de ticket comienzan colapsados y se despliegan en sitio sin perder el contexto.
- **Feedback inmediato (offline-first):** Los cambios se reflejan al instante con la caché local de Firestore y muestran un indicador discreto solo si hay sincronización pendiente.
