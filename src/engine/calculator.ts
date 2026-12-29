import { normalizeNumericString, toMinorUnits } from './money';

export type CalculatorErrorCode =
  | 'EMPTY_EXPRESSION'
  | 'INVALID_CHARACTER'
  | 'SYNTAX_ERROR'
  | 'UNBALANCED_PARENTHESES'
  | 'DIVISION_BY_ZERO'
  | 'OVERFLOW';

export type CalculatorResult =
  | { ok: true; value: number; minorUnits: number }
  | { ok: false; error: CalculatorErrorCode; message: string };

type Token =
  | { type: 'NUMBER'; value: number }
  | { type: 'OP'; value: '+' | '-' | '*' | '/' }
  | { type: 'LPAREN' }
  | { type: 'RPAREN' };

class CalculatorParseError extends Error {
  readonly code: CalculatorErrorCode;

  constructor(code: CalculatorErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i]!;

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '×' || ch === '÷') {
      const normalizedOp: '+' | '-' | '*' | '/' =
        ch === '×' ? '*' : ch === '÷' ? '/' : ch;
      tokens.push({ type: 'OP', value: normalizedOp });
      i += 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'LPAREN' });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'RPAREN' });
      i += 1;
      continue;
    }

    if (/[\d.,]/.test(ch)) {
      let numStr = '';
      while (i < input.length && /[\d.,]/.test(input[i]!)) {
        numStr += input[i]!;
        i += 1;
      }

      if (numStr === '.' || numStr === ',') {
        throw new CalculatorParseError('SYNTAX_ERROR', 'Número incompleto.');
      }

      let normalized: string;
      try {
        normalized = normalizeNumericString(numStr);
      } catch {
        throw new CalculatorParseError('SYNTAX_ERROR', `Número inválido: "${numStr}".`);
      }

      const value = Number(normalized);
      if (!Number.isFinite(value)) {
        throw new CalculatorParseError('OVERFLOW', 'El número excede el rango permitido.');
      }

      tokens.push({ type: 'NUMBER', value });
      continue;
    }

    throw new CalculatorParseError(
      'INVALID_CHARACTER',
      `Carácter no permitido en expresión: "${ch}".`
    );
  }

  return tokens;
}

/**
 * Parser de descenso recursivo seguro (sin eval ni new Function):
 *   Expr   := Term (('+' | '-') Term)*
 *   Term   := Unary (('*' | '/') Unary)*
 *   Unary  := ('+' | '-') Unary | Primary
 *   Primary:= NUMBER | '(' Expr ')'
 */
class ExpressionParser {
  private readonly tokens: ReadonlyArray<Token>;
  private pos = 0;

  constructor(tokens: ReadonlyArray<Token>) {
    this.tokens = tokens;
  }

  parse(): number {
    const value = this.parseExpression();
    if (this.pos < this.tokens.length) {
      const unexpected = this.tokens[this.pos];
      if (unexpected?.type === 'RPAREN') {
        throw new CalculatorParseError(
          'UNBALANCED_PARENTHESES',
          'Paréntesis de cierre sin apertura correspondiente.'
        );
      }
      throw new CalculatorParseError('SYNTAX_ERROR', 'Expresión aritmética incompleta o inválida.');
    }
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    const tok = this.tokens[this.pos];
    if (!tok) {
      throw new CalculatorParseError('SYNTAX_ERROR', 'Fin inesperado de la expresión.');
    }
    this.pos += 1;
    return tok;
  }

  private parseExpression(): number {
    let left = this.parseTerm();

    while (true) {
      const next = this.peek();
      if (next?.type === 'OP' && (next.value === '+' || next.value === '-')) {
        this.consume();
        const right = this.parseTerm();
        left = next.value === '+' ? left + right : left - right;
        if (!Number.isFinite(left)) {
          throw new CalculatorParseError('OVERFLOW', 'Resultado fuera de rango.');
        }
      } else {
        break;
      }
    }

    return left;
  }

  private parseTerm(): number {
    let left = this.parseUnary();

    while (true) {
      const next = this.peek();
      if (next?.type === 'OP' && (next.value === '*' || next.value === '/')) {
        this.consume();
        const right = this.parseUnary();
        if (next.value === '/') {
          if (right === 0) {
            throw new CalculatorParseError('DIVISION_BY_ZERO', 'No se puede dividir por cero.');
          }
          left = left / right;
        } else {
          left = left * right;
        }
        if (!Number.isFinite(left)) {
          throw new CalculatorParseError('OVERFLOW', 'Resultado fuera de rango.');
        }
      } else {
        break;
      }
    }

    return left;
  }

  private static readonly MAX_RECURSION_DEPTH = 64;
  private depth = 0;

  private parseUnary(): number {
    this.depth += 1;
    if (this.depth > ExpressionParser.MAX_RECURSION_DEPTH) {
      throw new CalculatorParseError('SYNTAX_ERROR', 'Expresión demasiado anidada.');
    }
    try {
      const next = this.peek();
      if (next?.type === 'OP' && (next.value === '+' || next.value === '-')) {
        this.consume();
        const operand = this.parseUnary();
        return next.value === '-' ? -operand : operand;
      }
      return this.parsePrimary();
    } finally {
      this.depth -= 1;
    }
  }

  private parsePrimary(): number {
    const tok = this.peek();
    if (!tok) {
      throw new CalculatorParseError('SYNTAX_ERROR', 'Expresión incompleta.');
    }

    if (tok.type === 'NUMBER') {
      this.consume();
      return tok.value;
    }

    if (tok.type === 'LPAREN') {
      this.consume();
      const value = this.parseExpression();
      const closing = this.peek();
      if (!closing || closing.type !== 'RPAREN') {
        throw new CalculatorParseError(
          'UNBALANCED_PARENTHESES',
          'Falta cerrar un paréntesis.'
        );
      }
      this.consume();
      return value;
    }

    if (tok.type === 'RPAREN') {
      throw new CalculatorParseError(
        'UNBALANCED_PARENTHESES',
        'Paréntesis de cierre inesperado.'
      );
    }

    throw new CalculatorParseError('SYNTAX_ERROR', 'Operador inesperado en la expresión.');
  }
}

/**
 * Evalúa una expresión aritmética de forma segura (sin eval ni new Function)
 * y devuelve el resultado en minor units (centavos enteros) o un error tipado.
 */
const MAX_EXPRESSION_LENGTH = 200;

export function evaluateExpression(input: string): CalculatorResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'EMPTY_EXPRESSION',
      message: 'La expresión está vacía.',
    };
  }
  if (trimmed.length > MAX_EXPRESSION_LENGTH) {
    return {
      ok: false,
      error: 'SYNTAX_ERROR',
      message: 'La expresión es demasiado larga.',
    };
  }

  try {
    const tokens = tokenize(trimmed);
    if (tokens.length === 0) {
      return {
        ok: false,
        error: 'EMPTY_EXPRESSION',
        message: 'La expresión está vacía.',
      };
    }

    const parser = new ExpressionParser(tokens);
    const value = parser.parse();

    if (!Number.isFinite(value)) {
      return {
        ok: false,
        error: 'OVERFLOW',
        message: 'El resultado excede el rango permitido.',
      };
    }

    let minorUnits: number;
    try {
      minorUnits = toMinorUnits(value);
    } catch {
      return {
        ok: false,
        error: 'OVERFLOW',
        message: 'El resultado excede el rango seguro de centavos.',
      };
    }

    return {
      ok: true,
      value: minorUnits / 100,
      minorUnits,
    };
  } catch (err) {
    if (err instanceof CalculatorParseError) {
      return {
        ok: false,
        error: err.code,
        message: err.message,
      };
    }
    return {
      ok: false,
      error: 'SYNTAX_ERROR',
      message: 'No se pudo interpretar la expresión.',
    };
  }
}
