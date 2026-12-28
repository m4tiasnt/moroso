# PRD — `Moroso`

## 1. Visión general
**Nombre:** `Moroso`  
**Tipo:** PWA colaborativa mobile-first de gastos grupales inspirada en Tricount.  
**Diferencial principal:** Protección de **liquidez real** del grupo, distinguiendo pagos inmediatos (plata que ya salió de la cuenta/bolsillo) frente a pagos diferidos con tarjeta de crédito, **sin gestionar fechas de cierre ni vencimiento de tarjetas**.

---

## 2. Arquitectura y Backend ($0 sin tarjeta)
- **Plataforma:** Firebase Spark (plan gratuito, sin tarjeta de crédito requerida).
- **Base de datos:** Cloud Firestore con `persistentLocalCache` habilitado para operación offline completa en viajes y sincronización en tiempo real mediante `onSnapshot`.
- **Autenticación:** Firebase Anonymous Auth silencioso al abrir la app (sin registro, sin email, sin contraseñas).
- **Hosting:** Firebase Hosting (SPA con rewrite a `/index.html`).
- **Acceso a salas:** Mediante URL compartible con código aleatorio de 12 caracteres (`groups/{groupId}`). La regla `allow list: if false;` impide enumerar salas.
- **Identificación rápida del usuario:** Selector "Soy [Nombre]" persistido en `localStorage` por `groupId`, modificable en cualquier momento desde Ajustes.

---

## 3. Modelo de Liquidez (2 niveles, sin fechas de tarjeta)
Todo pago o recepción de dinero se clasifica automáticamente en uno de dos tramos de liquidez según el medio de pago elegido:

| Tramo | Etiqueta UI | Medios incluidos |
| --- | --- | --- |
| `IMMEDIATE` | 🔴 Pagar ya | Medios globales: Efectivo, Débito, Transferencia, Pix, Billetera Virtual; más medios personalizados marcados como inmediatos. |
| `DEFERRED` | 🟢 Crédito / después | Tarjetas de crédito por participante (solo Nombre/Banco, ej. `"Visa Galicia"` — **sin** fechas de cierre ni vencimiento) o medios personalizados marcados como diferidos. |

---

## 4. Categorías
- **7 categorías por defecto** (con ícono de `lucide-react`):
  1. `Alojamiento`
  2. `Comida`
  3. `Transporte`
  4. `Salidas`
  5. `Supermercado`
  6. `Compras`
  7. `Otros`
- **Extensibilidad:** Los participantes pueden crear categorías personalizadas desde Ajustes.

---

## 5. Multimoneda flexible
- **Moneda base editable:** Configurable al crear el grupo y **editable en Ajustes** (no bloqueada).
- **Tabla de cotizaciones del grupo:** Mapa editable de tasas respecto a la moneda base + posibilidad de **override manual** de cotización en cada gasto individual.
- **Verdad original inmutable:** Cada movimiento almacena `originalAmountMinor` (entero en centavos), `originalCurrency`, `exchangeRate` aplicada y `baseAmountMinor`.
- **Cambio de moneda base:** Al cambiar la moneda base en Ajustes, se recalcula `baseAmountMinor` en lote (`writeBatch`) usando las cotizaciones vigentes **sin alterar nunca** `originalAmountMinor` ni `originalCurrency`.

---

## 6. Tipos de movimiento
Todos los montos se procesan en **minor units** (enteros en centavos) para evitar errores de punto flotante.

### 6.1 `EXPENSE` (Gasto compartido)
- Soporta **1 o múltiples pagadores** en el mismo gasto; cada línea de pagador especifica su medio de pago y hereda su `LiquidityTier` (`IMMEDIATE` o `DEFERRED`).
- En gastos con pagadores mixtos (ej. parte en débito y parte en crédito), el consumo de cada beneficiario se prorratea proporcionalmente entre `IMMEDIATE` y `DEFERRED` garantizando que la suma de balances cierre en `0` tanto por tramo como en el total global.
- **4 modos de reparto:**
  1. `EQUAL`: partes iguales (distribución determinista de restos con *Largest Remainder*).
  2. `EXACT`: montos exactos por beneficiario.
  3. `PERCENT`: porcentajes que suman 100%.
  4. `SHARES`: porciones/pesos relativos (ej. `1x`, `2x`, `0.5x`).

### 6.2 `TRANSFER` (Reembolso directo A → B)
- Registra un pago directo entre dos participantes.
- **No suma al gasto total del grupo.**
- Imputable a:
  - `IMMEDIATE`: cancela saldo en el tramo inmediato.
  - `DEFERRED`: cancela saldo en el tramo diferido.
  - `AUTO`: imputa primero contra la deuda en `IMMEDIATE` y aplica cualquier excedente a `DEFERRED`.

### 6.3 `INCOME` (Ingreso grupal)
- Registra un reintegro, descuento, devolución o fondo común recibido por un participante.
- Indica quién recibió el dinero, su tramo de liquidez (por defecto `IMMEDIATE`) y entre quiénes se reparte el beneficio (reduciendo su consumo neto).

---

## 7. Tickets opcionales
- Compresión en cliente a WebP/JPEG de hasta `800px` de lado mayor y `< 150 KB`.
- Almacenados en subcolección separada `groups/{groupId}/receipts/{expenseId}` con carga lazy para mantener liviano el stream principal de movimientos.

---

## 8. Balances, Liquidación, Exportación y Auditoría
- **Switch de moneda:**
  - `UNIFIED` (`Unificar en [Moneda base]`)
  - `BY_CURRENCY` (`Separar por moneda`)
- **Toggle de modo de liquidación:**
  - **Modo A — Por Liquidez (`BY_LIQUIDITY`):** Algoritmo Greedy independiente en 🔴 Pagar ya (`IMMEDIATE`) y 🟢 Crédito / después (`DEFERRED`).
  - **Modo B — Global Simplificado (`GLOBAL`):** Algoritmo Greedy único sobre el balance neto total.
- **Invariante matemático:** Al aplicar las transferencias sugeridas, todos los saldos cierran exactamente en `0`.
- **Acción rápida "Marcar como pagado":** Precarga un movimiento `TRANSFER` respetando moneda, participantes, monto y tramo de liquidez.
- **Exportación:**
  - **WhatsApp:** Resumen limpio y escaneable con gasto total, balances por persona y transferencias separadas en 🔴 Pagar ya y 🟢 Crédito / después (respetando vista unificada o por moneda).
  - **CSV:** Formato RFC-4180 con prefijo UTF-8 BOM (`\uFEFF`) compatible con Excel en español, con columnas: Fecha, Tipo, Título, Categoría, Pagadores, Medios/Liquidez, Beneficiarios, Moneda original, Monto original, Tasa, Moneda base, Monto base, Notas.
- **Auditoría y borrado lógico:**
  - Los movimientos eliminados conservan `deletedAt` y `deletedBy` y se excluyen de todos los cálculos.
  - Registro append-only de eventos en `groups/{groupId}/auditLogs`.

---

## 9. UX Mobile-First
- Navegación inferior fija de **3 tabs**: `Gastos | Balances | Ajustes` + botón flotante `+` (FAB).
- Soporte completo de modo claro y modo oscuro con alto contraste.
- **Regla de 3 toques** para cargar un gasto común: abrir `+` → ingresar monto/título → guardar (defaults: paga "Yo" con mi último medio usado, dividido entre "Todos" en partes iguales).
- **Divulgación progresiva:** Opciones avanzadas (otra moneda, múltiples pagadores, split avanzado, notas y ticket) permanecen colapsadas hasta que el usuario las necesita.
