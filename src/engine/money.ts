export interface AllocationWeight {
  participantId: string;
  weight: number;
}

/**
 * Convierte un número o string numérico (con '.' o ',' como separador decimal)
 * a minor units (centavos enteros).
 */
export function toMinorUnits(value: number | string): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RangeError('El importe numérico debe ser finito.');
    }
    const minor = Math.round((value + Number.EPSILON * Math.sign(value)) * 100);
    if (!Number.isSafeInteger(minor)) {
      throw new RangeError('El importe excede el rango seguro de enteros.');
    }
    return minor === 0 ? 0 : minor;
  }

  const trimmed = value.trim().replace(/\s+/g, '');
  if (!trimmed) {
    throw new RangeError('El importe no puede estar vacío.');
  }

  const normalized = normalizeNumericString(trimmed);
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    throw new RangeError(`Importe inválido: "${value}"`);
  }

  return toMinorUnits(parsed);
}

/**
 * Normaliza un string numérico con separadores de miles y/o decimales (',' o '.')
 * a formato estándar con '.' decimal.
 */
export function normalizeNumericString(raw: string): string {
  const str = raw.trim();
  if (!/^[+-]?[\d.,]+$/.test(str)) {
    throw new RangeError(`Formato numérico inválido: "${raw}"`);
  }

  const sign = str.startsWith('-') ? '-' : '';
  const body = str.replace(/^[+-]/, '');
  const dotCount = (body.match(/\./g) ?? []).length;
  const commaCount = (body.match(/,/g) ?? []).length;

  // Caso 1: contiene ambos separadores -> el último a la derecha es el decimal
  if (dotCount > 0 && commaCount > 0) {
    const lastDot = body.lastIndexOf('.');
    const lastComma = body.lastIndexOf(',');
    const decimalSep = lastDot > lastComma ? '.' : ',';
    const thousandsSep = decimalSep === '.' ? ',' : '.';
    const [intPart, decPart, ...rest] = body.split(decimalSep);
    if (rest.length > 0 || intPart === undefined || decPart === undefined) {
      throw new RangeError(`Separadores inválidos en "${raw}"`);
    }
    if (decPart.includes(thousandsSep)) {
      throw new RangeError(`Separador de miles en parte decimal en "${raw}"`);
    }
    const cleanInt = stripThousandsSeparator(intPart, thousandsSep, raw);
    return `${sign}${cleanInt}.${decPart}`;
  }

  // Caso 2: múltiples ocurrencias del mismo separador -> son separadores de miles
  if (dotCount > 1) {
    return `${sign}${stripThousandsSeparator(body, '.', raw)}`;
  }
  if (commaCount > 1) {
    return `${sign}${stripThousandsSeparator(body, ',', raw)}`;
  }

  // Caso 3: un solo separador -> se interpreta como separador decimal
  if (commaCount === 1) {
    return `${sign}${body.replace(',', '.')}`;
  }

  return `${sign}${body}`;
}

function stripThousandsSeparator(part: string, sep: string, original: string): string {
  const groups = part.split(sep);
  if (groups.length === 0 || !groups[0] || groups[0].length > 3) {
    throw new RangeError(`Agrupación de miles inválida en "${original}"`);
  }
  for (let i = 1; i < groups.length; i += 1) {
    if (groups[i]?.length !== 3) {
      throw new RangeError(`Agrupación de miles inválida en "${original}"`);
    }
  }
  return groups.join('');
}

/**
 * Convierte minor units (centavos enteros) a número decimal.
 */
export function fromMinorUnits(minorUnits: number): number {
  if (!Number.isSafeInteger(minorUnits)) {
    throw new RangeError(`minorUnits debe ser un entero seguro, recibido: ${minorUnits}`);
  }
  return minorUnits / 100;
}

const currencyFormatterCache = new Map<string, Intl.NumberFormat>();
const decimalFormatterCache = new Map<string, Intl.NumberFormat>();

function getCurrencyFormatter(locale: string, currency: string): Intl.NumberFormat {
  const upperCurrency = currency.toUpperCase();
  const key = `${locale}|${upperCurrency}`;
  let formatter = currencyFormatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: upperCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    currencyFormatterCache.set(key, formatter);
  }
  return formatter;
}

function getDecimalFormatter(locale: string): Intl.NumberFormat {
  let formatter = decimalFormatterCache.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    decimalFormatterCache.set(locale, formatter);
  }
  return formatter;
}

/**
 * Formatea minor units usando Intl.NumberFormat (cacheado por locale y moneda).
 */
export function formatMoney(
  minorUnits: number,
  currency: string,
  locale = 'es-AR'
): string {
  const safeMinor = Number.isFinite(minorUnits) ? minorUnits : 0;
  const amount = Number.isSafeInteger(safeMinor)
    ? fromMinorUnits(safeMinor)
    : safeMinor / 100;
  const normalizedCurrency =
    typeof currency === 'string' && currency.trim().length > 0
      ? currency.trim().toUpperCase()
      : 'USD';
  try {
    return getCurrencyFormatter(locale, normalizedCurrency).format(amount);
  } catch {
    try {
      const formattedNumber = getDecimalFormatter(locale).format(amount);
      return `${normalizedCurrency} ${formattedNumber}`;
    } catch {
      return `${normalizedCurrency} ${amount.toFixed(2)}`;
    }
  }
}

/**
 * Conversión multimoneda determinista a minor units de moneda base.
 * `exchangeRate` representa cuántas unidades de moneda base equivalen a 1 unidad de moneda original.
 */
export function convertToBaseMinor(originalMinor: number, exchangeRate: number): number {
  if (!Number.isSafeInteger(originalMinor)) {
    throw new RangeError('originalMinor debe ser un entero seguro.');
  }
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    throw new RangeError('exchangeRate debe ser un número finito positivo.');
  }
  const converted = Math.round(originalMinor * exchangeRate);
  if (!Number.isSafeInteger(converted)) {
    throw new RangeError('El monto convertido excede el rango seguro de enteros.');
  }
  if (converted === 0) {
    return originalMinor === 0 ? 0 : Math.sign(originalMinor);
  }
  return converted;
}

function compareParticipantIds(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Distribuye `totalMinor` entre los participantes proporcionalmente a `weights`
 * usando el método Largest Remainder con desempate determinista por `participantId` ascendente.
 * Garantiza estrictamente `sum(output) === totalMinor`.
 */
export function allocateMinorUnits(
  totalMinor: number,
  weights: ReadonlyArray<AllocationWeight>
): Record<string, number> {
  if (!Number.isSafeInteger(totalMinor)) {
    throw new RangeError('totalMinor debe ser un entero seguro.');
  }
  if (weights.length === 0) {
    if (totalMinor === 0) return {};
    throw new RangeError('Se requiere al menos un participante para repartir un monto no nulo.');
  }

  // Consolida pesos por participantId si hubiera duplicados
  const aggregatedWeights = new Map<string, number>();
  for (const item of weights) {
    if (!Number.isFinite(item.weight) || item.weight < 0) {
      throw new RangeError(`Peso inválido para ${item.participantId}: ${item.weight}`);
    }
    aggregatedWeights.set(
      item.participantId,
      (aggregatedWeights.get(item.participantId) ?? 0) + item.weight
    );
  }

  const entries = Array.from(aggregatedWeights.entries()).sort(([idA], [idB]) =>
    compareParticipantIds(idA, idB)
  );

  const result: Record<string, number> = {};
  if (totalMinor === 0) {
    for (const [participantId] of entries) {
      result[participantId] = 0;
    }
    return result;
  }

  const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) {
    throw new RangeError('La suma de pesos debe ser finita y mayor a 0.');
  }

  const sign = totalMinor < 0 ? -1 : 1;
  const absTotal = Math.abs(totalMinor);

  // Camino exacto sin pérdida de precisión flotante cuando los pesos enteros ya suman absTotal (ej. EXACT)
  if (
    totalWeight === absTotal &&
    entries.every(([, w]) => Number.isSafeInteger(w) && w >= 0)
  ) {
    for (const [participantId, weight] of entries) {
      const val = weight * sign;
      result[participantId] = val === 0 ? 0 : val;
    }
    return result;
  }

  const shares = entries.map(([participantId, weight]) => {
    // Usar absTotal * (weight / totalWeight) evita overflow de (absTotal * weight) hacia Infinity
    const ratio = weight / totalWeight;
    const exact = absTotal * ratio;
    const floored = Math.floor(exact);
    const remainder = exact - floored;
    return { participantId, weight, floored, remainder };
  });

  const distributed = shares.reduce((sum, item) => sum + item.floored, 0);
  const leftover = absTotal - distributed;

  const extraById = new Map<string, number>();

  if (leftover > 0) {
    // Ordenar por resto descendente; empate determinista por participantId ascendente
    const ranked = [...shares]
      .filter((item) => item.weight > 0)
      .sort((a, b) => {
        const diff = b.remainder - a.remainder;
        if (Math.abs(diff) > 1e-12) {
          return diff;
        }
        return compareParticipantIds(a.participantId, b.participantId);
      });

    for (let i = 0; i < leftover; i += 1) {
      const candidate = ranked[i % ranked.length];
      if (candidate) {
        extraById.set(
          candidate.participantId,
          (extraById.get(candidate.participantId) ?? 0) + 1
        );
      }
    }
  } else if (leftover < 0) {
    // Ajuste defensivo si el redondeo flotante superó absTotal en alguna unidad
    const excess = -leftover;
    const rankedForTrim = [...shares]
      .filter((item) => item.floored > 0)
      .sort((a, b) => {
        const diff = a.remainder - b.remainder;
        if (Math.abs(diff) > 1e-12) {
          return diff;
        }
        return compareParticipantIds(b.participantId, a.participantId);
      });

    let remainingExcess = excess;
    while (remainingExcess > 0 && rankedForTrim.length > 0) {
      let progressed = false;
      for (const candidate of rankedForTrim) {
        if (remainingExcess <= 0) break;
        const currentExtra = extraById.get(candidate.participantId) ?? 0;
        if (candidate.floored + currentExtra > 0) {
          extraById.set(candidate.participantId, currentExtra - 1);
          remainingExcess -= 1;
          progressed = true;
        }
      }
      if (!progressed) break;
    }
  }

  for (const item of shares) {
    const val = (item.floored + (extraById.get(item.participantId) ?? 0)) * sign;
    result[item.participantId] = val === 0 ? 0 : val;
  }

  return result;
}
