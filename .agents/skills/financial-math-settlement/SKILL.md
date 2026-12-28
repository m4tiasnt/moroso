---
name: financial-math-settlement
description: Reglas estrictas de matemática financiera en minor units, prorrateo determinista de restos, parser aritmético seguro y verificación obligatoria con Vitest para el motor de Moroso.
---

# Financial Math & Settlement Skill

Aplica siempre que se cree, modifique o revise código en `src/engine/` o contratos monetarios en `src/types/domain.ts`.

## 1. Regla de oro: Enteros en minor units
- **Prohibido** operar con `number` decimal (ej. `10.50`) para acumular balances, repartir gastos o calcular transferencias.
- Todo importe interno debe representarse en **minor units** (enteros en centavos, ej. `$10,50` → `1050`) y validarse con `Number.isSafeInteger()`.
- Solo se convierte a decimal en los bordes: al parsear input del usuario (`toMinorUnits`) o al formatear para UI/export (`fromMinorUnits`, `formatMoney`).

## 2. Distribución determinista de restos (Largest Remainder)
- Cualquier reparto (`EQUAL`, `PERCENT`, `SHARES`, o prorrateo entre `IMMEDIATE` y `DEFERRED` en gastos con múltiples pagadores) debe usar `allocateMinorUnits(totalMinor, weights)`.
- Algoritmo obligatorio:
  1. Calcular cuotas exactas en coma flotante únicamente para obtener parte entera (`Math.trunc` / `Math.floor`) y resto fraccional.
  2. Calcular el remanente entero `remainder = totalMinor - sum(floors)`.
  3. Ordenar candidatos por resto descendente y **desempatar siempre de forma determinista por `participantId` ascendente (`localeCompare` binario / `<`)**.
  4. Repartir `1` unidad menor a los primeros `remainder` participantes.
- **Invariante obligatorio:**
  - `sum(balances.global) === 0`
  - `sum(balances.immediate) === 0`
  - `sum(balances.deferred) === 0`
  - Al aplicar las transferencias sugeridas por `computeSettlement`, todos los saldos resultantes deben quedar exactamente en `0`.

## 3. Reglas de movimientos
- Ignorar siempre movimientos con borrado lógico (`deletedAt != null`).
- `TRANSFER` **nunca** suma al gasto total del grupo.
- En `TRANSFER` con `allocation: 'AUTO'`, cancelar primero la deuda en `IMMEDIATE` y volcar el excedente en `DEFERRED`.
- En `EXPENSE` con múltiples pagadores mixtos (`IMMEDIATE` + `DEFERRED`), cada beneficiario absorbe consumo en ambos tramos en proporción al aporte de cada tramo, respetando `sum === 0` en cada tramo.
- En `INCOME`, quien recibe el dinero queda deudor de ese ingreso hacia los beneficiarios (en el tramo de liquidez indicado, default `IMMEDIATE`).

## 4. Parser aritmético seguro
- **Prohibido** usar `eval()`, `new Function()`, o dependencias de terceros inseguras.
- Usar exclusivamente el parser shunting-yard / descenso recursivo de `src/engine/calculator.ts`.
- Soportar `+`, `-`, `*`, `/`, paréntesis, espacios y separadores `,` y `.` de forma predecible.
- Retornar siempre un resultado tipado (`{ ok: true, minorUnits }` o `{ ok: false, error }`) sin lanzar excepciones ante división por cero o sintaxis incompleta.

## 5. Verificación obligatoria
- Tras tocar cualquier archivo en `src/engine/` o `src/types/domain.ts`, ejecutar obligatoriamente:
  ```bash
  npx vitest run
  npx tsc -b --noEmit
  ```
- Ningún cambio en el motor financiero está terminado si falla algún test o si falta un test para el nuevo caso borde.
