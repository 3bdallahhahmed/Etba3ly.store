// src/utils/mathExpression.js
// Safe, dependency-free arithmetic evaluator for SolidWorks-style inline dimension & price inputs.

const ARABIC_ZERO = 0x0660;
const EXT_ARABIC_ZERO = 0x06f0;

export function normalizeMathInput(raw) {
  if (raw === null || raw === undefined) return '';
  let str = String(raw).trim();
  if (!str) return '';

  // Normalize Eastern Arabic & Persian numerals and decimal separator
  str = str.replace(/[\u0660-\u0669]/g, ch => String(ch.charCodeAt(0) - ARABIC_ZERO));
  str = str.replace(/[\u06f0-\u06f9]/g, ch => String(ch.charCodeAt(0) - EXT_ARABIC_ZERO));
  str = str.replace(/٫/g, '.');

  // Strip optional leading '=' (Excel / CAD equation style)
  if (str.startsWith('=')) {
    str = str.slice(1).trim();
  }

  // Normalize common math glyph variants
  str = str.replace(/[\u00d7\u2715\u2716]/g, '*').replace(/\u00f7/g, '/').replace(/[\u2212\u2013\u2014]/g, '-');
  str = str.replace(/\*\*/g, '^');

  // Convert 'x' or 'X' when used as multiplication operator between values/parens (e.g. "5x2", "5 x 2")
  let prev;
  do {
    prev = str;
    str = str.replace(/([\d.)])\s*[xX]\s*([\d.(])/g, '$1*$2');
  } while (str !== prev);

  return str.trim();
}

export function hasMathOperators(raw) {
  const norm = normalizeMathInput(raw);
  if (!norm) return false;
  // Ignore a single leading unary + or - on a plain number like "-5" or "+10"
  const body = norm.replace(/^[+-]\s*/, '');
  return /[+\-*/^()]/.test(body);
}

function tokenizeExpression(expr) {
  const tokens = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      const slice = expr.slice(i);
      const match = slice.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i);
      if (!match) {
        throw new Error('Invalid number syntax');
      }
      const num = Number(match[0]);
      if (!Number.isFinite(num)) {
        throw new Error('Invalid numeric literal');
      }
      tokens.push({ type: 'num', value: num });
      i += match[0].length;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '(' || ch === ')') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    throw new Error(`Unexpected character "${ch}"`);
  }

  return tokens;
}

/**
 * Evaluates a math expression string safely using a recursive-descent parser.
 * Supports +, -, *, /, ^, parentheses, decimals, and unary signs.
 */
export function evaluateMathExpression(raw, options = {}) {
  const {
    allowNegative = false,
    min = allowNegative ? -Infinity : 0,
    max = Infinity,
    precision = 2
  } = options;

  const normalized = normalizeMathInput(raw);
  if (!normalized) {
    return { ok: false, empty: true, isExpression: false, error: 'Empty input' };
  }

  const isExpression = hasMathOperators(normalized);

  let tokens;
  try {
    tokens = tokenizeExpression(normalized);
  } catch (err) {
    return { ok: false, empty: false, isExpression, error: err.message || 'Invalid expression' };
  }

  if (tokens.length === 0) {
    return { ok: false, empty: true, isExpression: false, error: 'Empty input' };
  }

  let cursor = 0;
  const peek = () => tokens[cursor];
  const consume = () => tokens[cursor++];

  function parseExpression() {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      if (op === '/') {
        if (right === 0) throw new Error('Cannot divide by zero');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const operand = parseUnary();
      return op === '-' ? -operand : operand;
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePrimary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      const exponent = parseUnary();
      return Math.pow(base, exponent);
    }
    return base;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) {
      throw new Error('Incomplete expression');
    }
    if (tok.type === 'num') {
      consume();
      return tok.value;
    }
    if (tok.type === 'op' && tok.value === '(') {
      consume();
      const val = parseExpression();
      if (peek()?.type !== 'op' || peek().value !== ')') {
        throw new Error('Missing closing parenthesis');
      }
      consume();
      return val;
    }
    throw new Error(`Unexpected token "${tok.value}"`);
  }

  let rawResult;
  try {
    rawResult = parseExpression();
    if (cursor !== tokens.length) {
      throw new Error('Unexpected trailing input');
    }
    if (!Number.isFinite(rawResult)) {
      throw new Error('Result is not a finite number');
    }
  } catch (err) {
    return { ok: false, empty: false, isExpression, error: err.message || 'Invalid expression' };
  }

  const lowerBound = allowNegative ? min : Math.max(0, min);
  const clamped = Math.max(lowerBound, Math.min(max, rawResult));
  const factor = Math.pow(10, precision);
  let rounded = Math.round((clamped + Number.EPSILON) * factor) / factor;
  if (Object.is(rounded, -0)) rounded = 0;

  return {
    ok: true,
    empty: false,
    isExpression,
    value: rounded,
    formatted: String(rounded)
  };
}

export function formatEditableNumber(val, precision = 2) {
  if (val === '' || val === null || val === undefined) return '';
  const num = Number(val);
  if (!Number.isFinite(num)) return '';
  const factor = Math.pow(10, precision);
  let rounded = Math.round((num + Number.EPSILON) * factor) / factor;
  if (Object.is(rounded, -0)) rounded = 0;
  return String(rounded);
}
