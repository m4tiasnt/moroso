---
name: moroso-ux
description: Reglas de UX mobile-first para Moroso: regla de 3 toques, divulgación progresiva, ergonomía táctil >= 44px, safe areas y lenguaje libre de jerga técnica.
---

# Moroso UX Skill

Aplica siempre que se diseñen o implementen pantallas, formularios, modales o componentes de UI para `Moroso`.

## 1. Regla de 3 toques para gasto rápido
El flujo más frecuente (cargar un gasto común) debe poder completarse en **3 toques** sin navegar por submenús:
1. Tocar el botón flotante `+` (FAB).
2. Ingresar monto (con soporte de calculadora inline) y título.
3. Tocar **Guardar**.

**Defaults obligatorios al abrir el formulario de gasto:**
- **Pagador:** "Yo" (el participante guardado en `localStorage` para el `groupId` actual).
- **Medio de pago:** El último medio usado por ese participante (heredando su tramo `IMMEDIATE` o `DEFERRED` automáticamente).
- **Reparto:** Entre **Todos** los participantes activos en partes iguales (`EQUAL`).
- **Moneda:** Moneda base del grupo.

## 2. Divulgación progresiva
Mantener la pantalla principal de carga despejada. Las siguientes opciones deben arrancar **colapsadas** (accesibles mediante chips/acordeones discretos):
- Cambio de moneda y override manual de cotización.
- Múltiples pagadores en un mismo gasto.
- Modos de reparto avanzados (`EXACT`, `PERCENT`, `SHARES`) y exclusión individual de participantes.
- Notas adicionales y carga de foto de ticket.

## 3. Ergonomía táctil y layout Mobile-First
- **Targets táctiles:** Todo elemento interactivo (botones, tabs, chips, toggles, filas clicables) debe medir al menos `44px × 44px`.
- **Navegación inferior fija:** Exactamente **3 tabs** (`Gastos | Balances | Ajustes`) + **FAB `+`** en zona alcanzable con el pulgar.
- **Safe Areas:** Aplicar padding inferior con `env(safe-area-inset-bottom)` en la barra de navegación, drawers y botones fijos al pie para compatibilidad con iOS/Android PWA standalone.
- **Tipografía numérica:** Usar `tabular-nums` en todos los montos, totales y balances.

## 4. Claridad y lenguaje humano
- **Cero jerga técnica:** Nunca mostrar `IMMEDIATE`, `DEFERRED`, `BY_LIQUIDITY`, `minorUnits` ni términos contables complejos.
- Etiquetas visibles estándar:
  - 🔴 **Pagar ya** (pagos inmediatos)
  - 🟢 **Crédito / después** (pagos diferidos con tarjeta)
- En Balances, el botón **"Marcar como pagado"** debe precargar el formulario de reembolso (`TRANSFER`) con pagador, receptor, monto, moneda y tramo ya completos.
- Mantener estética *utilitarian / quiet*, alto contraste en modo claro y oscuro, y feedback visual inmediato acorde al funcionamiento offline-first.
