import { describe, expect, it } from 'vitest';
import {
  MAX_RECEIPT_DIMENSION,
  computeScaledDimensions,
  estimateDataUrlSizeBytes,
} from '../receipts';

describe('computeScaledDimensions', () => {
  it('mantiene las dimensiones originales si ambos lados son <= 800px', () => {
    expect(computeScaledDimensions(640, 480)).toEqual({ width: 640, height: 480 });
    expect(computeScaledDimensions(800, 800)).toEqual({ width: 800, height: 800 });
  });

  it('reduce el lado mayor a 800px manteniendo proporción en horizontal y vertical', () => {
    expect(computeScaledDimensions(1600, 1200)).toEqual({
      width: MAX_RECEIPT_DIMENSION,
      height: 600,
    });
    expect(computeScaledDimensions(1000, 2000)).toEqual({
      width: 400,
      height: MAX_RECEIPT_DIMENSION,
    });
  });

  it('rechaza dimensiones no positivas', () => {
    expect(() => computeScaledDimensions(0, 100)).toThrow(RangeError);
    expect(() => computeScaledDimensions(100, -10)).toThrow(RangeError);
  });
});

describe('estimateDataUrlSizeBytes', () => {
  it('calcula correctamente los bytes binarios de un data URL base64', () => {
    // "Hola" (4 bytes) -> "SG9sYQ=="
    expect(estimateDataUrlSizeBytes('data:image/webp;base64,SG9sYQ==')).toBe(4);
    // "ABC" (3 bytes) -> "QUJD"
    expect(estimateDataUrlSizeBytes('data:image/jpeg;base64,QUJD')).toBe(3);
    expect(estimateDataUrlSizeBytes('invalido')).toBe(0);
  });
});
