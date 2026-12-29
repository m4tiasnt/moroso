import { describe, expect, it } from 'vitest';
import { evaluateExpression } from '../calculator';

describe('evaluateExpression (safe arithmetic parser)', () => {
  it('evaluates basic additions, subtractions, multiplications, and divisions', () => {
    expect(evaluateExpression('4500+1200')).toEqual({
      ok: true,
      value: 5700,
      minorUnits: 570000,
    });
    expect(evaluateExpression('10000*1.1')).toEqual({
      ok: true,
      value: 11000,
      minorUnits: 1100000,
    });
    expect(evaluateExpression('100 + 20 * 3')).toEqual({
      ok: true,
      value: 160,
      minorUnits: 16000,
    });
    expect(evaluateExpression('500 - 125.75')).toEqual({
      ok: true,
      value: 374.25,
      minorUnits: 37425,
    });
  });

  it('handles parentheses, spaces, commas as decimals, and unary operators', () => {
    expect(evaluateExpression('(1500,50 + 800) / 2')).toEqual({
      ok: true,
      value: 1150.25,
      minorUnits: 115025,
    });
    expect(evaluateExpression('  ( (10 + 5) * 2 ) - 4  ')).toEqual({
      ok: true,
      value: 26,
      minorUnits: 2600,
    });
    expect(evaluateExpression('-50 + 200')).toEqual({
      ok: true,
      value: 150,
      minorUnits: 15000,
    });
    expect(evaluateExpression('100 × 2 ÷ 4')).toEqual({
      ok: true,
      value: 50,
      minorUnits: 5000,
    });
  });

  it('handles thousands separators predictably', () => {
    expect(evaluateExpression('1.500,50 + 500')).toEqual({
      ok: true,
      value: 2000.5,
      minorUnits: 200050,
    });
    expect(evaluateExpression('1,500.50 + 500')).toEqual({
      ok: true,
      value: 2000.5,
      minorUnits: 200050,
    });
    expect(evaluateExpression('1.000.000 / 4')).toEqual({
      ok: true,
      value: 250000,
      minorUnits: 25000000,
    });
  });

  it('returns typed error on division by zero', () => {
    const direct = evaluateExpression('100 / 0');
    expect(direct.ok).toBe(false);
    if (!direct.ok) {
      expect(direct.error).toBe('DIVISION_BY_ZERO');
    }

    const computed = evaluateExpression('100 / (5 - 5)');
    expect(computed.ok).toBe(false);
    if (!computed.ok) {
      expect(computed.error).toBe('DIVISION_BY_ZERO');
    }
  });

  it('returns typed errors on empty, incomplete, or unbalanced expressions', () => {
    const empty = evaluateExpression('   ');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toBe('EMPTY_EXPRESSION');

    const incomplete = evaluateExpression('100 +');
    expect(incomplete.ok).toBe(false);
    if (!incomplete.ok) expect(incomplete.error).toBe('SYNTAX_ERROR');

    const missingClose = evaluateExpression('(100 + 20');
    expect(missingClose.ok).toBe(false);
    if (!missingClose.ok) expect(missingClose.error).toBe('UNBALANCED_PARENTHESES');

    const extraClose = evaluateExpression('100 + 20)');
    expect(extraClose.ok).toBe(false);
    if (!extraClose.ok) expect(extraClose.error).toBe('UNBALANCED_PARENTHESES');
  });

  it('rejects arbitrary code injection attempts safely', () => {
    const payloads = [
      'alert(1)',
      'process.exit(1)',
      "new Function('return 1')()",
      '1+1; globalThis.__hacked = true',
      'constructor.constructor("return 1")()',
      'Math.max(1, 2)',
    ];

    for (const payload of payloads) {
      const res = evaluateExpression(payload);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toBe('INVALID_CHARACTER');
      }
    }

    expect((globalThis as Record<string, unknown>).__hacked).toBeUndefined();
  });

  it('rejects excessively long or deeply nested expressions safely', () => {
    const tooLong = evaluateExpression('1+'.repeat(150) + '1');
    expect(tooLong.ok).toBe(false);

    const deeplyNested = evaluateExpression('('.repeat(80) + '1' + ')'.repeat(80));
    expect(deeplyNested.ok).toBe(false);
  });
});
