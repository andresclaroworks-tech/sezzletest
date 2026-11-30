/**
 * Pure state machine behind the keypad.
 *
 * It owns *input editing* only (digits, decimal point, sign, backspace,
 * operator sequencing). It never does arithmetic itself: whenever a result is
 * needed, `press` returns a `CalcRequest` for the backend, and the caller feeds
 * the outcome back through `resolve` or `fail`. That keeps the backend the
 * single source of truth for maths while the input logic stays synchronous
 * and trivially unit-testable.
 *
 * Operations chain like a pocket calculator, evaluating left to right
 * ("immediate execution"): 2 + 3 × 4 = 20.
 */
import { formatResult } from './format';
import { OP_SYMBOL, type BinaryOp, type OperationName } from './operations';

/** Maximum number of digits the user can type into one number. */
export const MAX_DIGITS = 15;

export type Key =
  | { type: 'digit'; digit: string }
  | { type: 'decimal' }
  | { type: 'sign' }
  | { type: 'backspace' }
  | { type: 'clear' }
  | { type: 'operator'; op: BinaryOp }
  | { type: 'equals' }
  | { type: 'sqrt' }
  | { type: 'percent' };

export interface CalcState {
  /** Text being typed. Only meaningful while `value` is null. */
  entry: string;
  /** A computed (or loaded) number on display; typing a digit replaces it. */
  value: number | null;
  /** Left-hand operand of the pending operation. */
  accumulator: number | null;
  pendingOp: BinaryOp | null;
  /** True right after an operator key: the next key starts the right-hand operand. */
  awaitingOperand: boolean;
  /** Secondary display line, e.g. "12 ×" or "12 × 3 =". */
  expression: string;
  error: string | null;
}

interface BaseRequest {
  operation: OperationName;
  operands: number[];
  /** Human-readable form, used for the display and history. */
  expression: string;
}

/**
 * A calculation the backend must perform, tagged with what to do with the result:
 *   chain:   "a op b" was completed by another operator; continue with nextOp.
 *   equals:  "a op b =" — show the final result.
 *   operand: √ or % transformed the current operand in place.
 */
export type CalcRequest =
  (BaseRequest & { kind: 'chain'; nextOp: BinaryOp }) | (BaseRequest & { kind: 'equals' | 'operand' });

export interface Transition {
  state: CalcState;
  request?: CalcRequest;
}

export const initialState: CalcState = {
  entry: '0',
  value: null,
  accumulator: null,
  pendingOp: null,
  awaitingOperand: false,
  expression: '',
  error: null,
};

/** Numeric value currently shown on the main display. */
export function currentValue(state: CalcState): number {
  return state.value ?? Number(state.entry);
}

/** Text for the main display. */
export function displayText(state: CalcState): string {
  if (state.error) return state.error;
  return state.value !== null ? formatResult(state.value) : state.entry;
}

/** Applies a key press. Returns the next state and, if needed, a backend request. */
export function press(state: CalcState, key: Key): Transition {
  if (key.type === 'clear') return { state: initialState };

  if (state.error) {
    // After an error only "start over" style keys do anything.
    switch (key.type) {
      case 'digit':
      case 'decimal':
        return press(initialState, key); // start a fresh number
      case 'backspace':
        return { state: initialState };
      default:
        return { state };
    }
  }

  switch (key.type) {
    case 'digit':
      return { state: typeDigit(state, key.digit) };
    case 'decimal':
      return { state: typeDecimal(state) };
    case 'sign':
      return { state: toggleSign(state) };
    case 'backspace':
      return { state: backspace(state) };
    case 'operator':
      return pressOperator(state, key.op);
    case 'equals':
      return pressEquals(state);
    case 'sqrt':
      return {
        state,
        request: {
          operation: 'sqrt',
          operands: [currentValue(state)],
          kind: 'operand',
          expression: `√${parenthesise(operandText(state))}`,
        },
      };
    case 'percent':
      return { state, request: percentRequest(state) };
  }
}

/** Applies a successful backend result for `request`. */
export function resolve(state: CalcState, request: CalcRequest, result: number): CalcState {
  switch (request.kind) {
    case 'chain':
      return {
        ...state,
        value: result,
        accumulator: result,
        pendingOp: request.nextOp,
        awaitingOperand: true,
        expression: `${formatResult(result)} ${OP_SYMBOL[request.nextOp]}`,
      };
    case 'equals':
      return { ...initialState, value: result, expression: `${request.expression} =` };
    case 'operand':
      return {
        ...state,
        value: result,
        awaitingOperand: false,
        expression: state.pendingOp ? state.expression : `${request.expression} =`,
      };
  }
}

/** Applies a failed backend request: shows the error and resets the calculation. */
export function fail(request: CalcRequest, message: string): CalcState {
  return { ...initialState, error: message, expression: request.expression };
}

/** Puts a number (from history or the clipboard) on the display as the current operand. */
export function loadValue(state: CalcState, value: number): CalcState {
  if (state.error) return { ...initialState, value };
  return {
    ...state,
    value: value === 0 ? 0 : value,
    awaitingOperand: false,
    expression: state.pendingOp ? state.expression : '',
  };
}

// ---- input editing ----------------------------------------------------------

/** State ready for typing a fresh number (replacing a result or an operand placeholder). */
function startEntry(state: CalcState): CalcState {
  if (state.value === null) return state;
  return {
    ...state,
    value: null,
    entry: '0',
    awaitingOperand: false,
    // A finished calculation ("2 + 3 =") is cleared once a new number is typed.
    expression: state.pendingOp ? state.expression : '',
  };
}

function digitCount(entry: string): number {
  return entry.replace(/[^0-9]/g, '').length;
}

function typeDigit(state: CalcState, digit: string): CalcState {
  if (!/^[0-9]$/.test(digit)) return state;
  const s = startEntry(state);
  if (s.entry === '0') return { ...s, entry: digit };
  if (s.entry === '-0') return { ...s, entry: `-${digit}` };
  if (digitCount(s.entry) >= MAX_DIGITS) return s;
  return { ...s, entry: s.entry + digit };
}

function typeDecimal(state: CalcState): CalcState {
  const s = startEntry(state);
  if (s.entry.includes('.')) return s;
  return { ...s, entry: `${s.entry}.` };
}

function toggleSign(state: CalcState): CalcState {
  if (state.awaitingOperand) {
    // Start typing a negative right-hand operand.
    return { ...startEntry(state), entry: '-0' };
  }
  if (state.value !== null) {
    const negated = -state.value;
    return { ...state, value: negated === 0 ? 0 : negated };
  }
  const entry = state.entry.startsWith('-') ? state.entry.slice(1) : `-${state.entry}`;
  return { ...state, entry };
}

function backspace(state: CalcState): CalcState {
  if (state.value !== null) return state; // results aren't editable
  const entry = state.entry.slice(0, -1);
  return { ...state, entry: entry === '' || entry === '-' ? '0' : entry };
}

// ---- operations ---------------------------------------------------------------

function pressOperator(state: CalcState, op: BinaryOp): Transition {
  const { pendingOp, accumulator } = state;

  // Operator pressed twice in a row: just swap it.
  if (pendingOp && state.awaitingOperand && accumulator !== null) {
    return {
      state: { ...state, pendingOp: op, expression: `${formatResult(accumulator)} ${OP_SYMBOL[op]}` },
    };
  }

  if (pendingOp && accumulator !== null) {
    return {
      state,
      request: {
        operation: pendingOp,
        operands: [accumulator, currentValue(state)],
        kind: 'chain',
        nextOp: op,
        expression: binaryExpression(accumulator, pendingOp, state),
      },
    };
  }

  const value = currentValue(state);
  return {
    state: {
      ...state,
      value: value === 0 ? 0 : value,
      accumulator: value,
      pendingOp: op,
      awaitingOperand: true,
      expression: `${operandText(state)} ${OP_SYMBOL[op]}`,
    },
  };
}

function pressEquals(state: CalcState): Transition {
  const { pendingOp, accumulator } = state;
  if (!pendingOp || accumulator === null) return { state };
  return {
    state,
    request: {
      operation: pendingOp,
      operands: [accumulator, currentValue(state)],
      kind: 'equals',
      expression: binaryExpression(accumulator, pendingOp, state),
    },
  };
}

/**
 * Percent follows the usual calculator convention:
 *   a + b%  /  a − b%  →  b% is "b percent of a"   (200 + 10% = 220)
 *   otherwise          →  b% is b / 100            (50 × 10% = 5)
 */
function percentRequest(state: CalcState): CalcRequest {
  const operand = currentValue(state);
  const { pendingOp, accumulator } = state;
  if ((pendingOp === 'add' || pendingOp === 'subtract') && accumulator !== null) {
    return {
      operation: 'percentage',
      operands: [operand, accumulator],
      kind: 'operand',
      expression: `${operandText(state)}% of ${formatResult(accumulator)}`,
    };
  }
  return {
    operation: 'percentage',
    operands: [operand, 1],
    kind: 'operand',
    expression: `${operandText(state)}%`,
  };
}

// ---- text helpers ---------------------------------------------------------------

/** The current operand as text: typed digits are kept verbatim (minus a trailing "."). */
function operandText(state: CalcState): string {
  if (state.value !== null) return formatResult(state.value);
  return state.entry.endsWith('.') ? state.entry.slice(0, -1) : state.entry;
}

function binaryExpression(accumulator: number, op: BinaryOp, state: CalcState): string {
  return `${formatResult(accumulator)} ${OP_SYMBOL[op]} ${parenthesiseNegative(operandText(state))}`;
}

function parenthesise(text: string): string {
  return /^[0-9.e+]+$/.test(text) ? text : `(${text})`;
}

function parenthesiseNegative(text: string): string {
  return text.startsWith('-') ? `(${text})` : text;
}
