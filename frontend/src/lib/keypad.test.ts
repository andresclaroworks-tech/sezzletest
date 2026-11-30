import { describe, expect, it } from 'vitest';
import { keyFromKeyboard, keyId } from './keyboard';
import {
  currentValue,
  displayText,
  fail,
  initialState,
  loadValue,
  MAX_DIGITS,
  press,
  resolve,
  type CalcRequest,
  type CalcState,
  type Key,
} from './keypad';
import type { BinaryOp } from './operations';

const d = (digit: string): Key => ({ type: 'digit', digit });
const op = (o: BinaryOp): Key => ({ type: 'operator', op: o });
const K = {
  dot: { type: 'decimal' } as Key,
  sign: { type: 'sign' } as Key,
  back: { type: 'backspace' } as Key,
  clear: { type: 'clear' } as Key,
  eq: { type: 'equals' } as Key,
  sqrt: { type: 'sqrt' } as Key,
  pct: { type: 'percent' } as Key,
};

/** Reference arithmetic standing in for the backend. */
function compute(req: CalcRequest): number {
  const [a = 0, b = 0] = req.operands;
  switch (req.operation) {
    case 'add':
      return a + b;
    case 'subtract':
      return a - b;
    case 'multiply':
      return a * b;
    case 'divide':
      return a / b;
    case 'power':
      return a ** b;
    case 'sqrt':
      return Math.sqrt(a);
    case 'percentage':
      return (a / 100) * b;
  }
}

/**
 * Feeds a sequence of keys (a string like "12+3=" or Key objects) through the
 * machine, resolving any requests synchronously. Returns the final state and
 * every request that was issued.
 */
function run(keys: string | Key[], start: CalcState = initialState) {
  const list: Key[] =
    typeof keys === 'string'
      ? [...keys].map((c) => {
          const k = keyFromKeyboard(c);
          if (!k) throw new Error(`unmapped test key ${c}`);
          return k;
        })
      : keys;
  let state = start;
  const requests: CalcRequest[] = [];
  for (const key of list) {
    const t = press(state, key);
    state = t.state;
    if (t.request) {
      requests.push(t.request);
      state = resolve(state, t.request, compute(t.request));
    }
  }
  return { state, requests, text: displayText(state) };
}

describe('typing numbers', () => {
  it('starts at 0 and replaces the leading zero', () => {
    expect(displayText(initialState)).toBe('0');
    expect(run('7').text).toBe('7');
    expect(run('007').text).toBe('7');
    expect(run('120').text).toBe('120');
  });

  it('allows a single decimal point and a leading "0."', () => {
    expect(run('.5').text).toBe('0.5');
    expect(run('1.2.3').text).toBe('1.23');
    expect(run('0.').text).toBe('0.');
  });

  it(`caps input at ${MAX_DIGITS} digits`, () => {
    expect(run('1'.repeat(MAX_DIGITS + 5)).text).toBe('1'.repeat(MAX_DIGITS));
    expect(run('0.' + '1'.repeat(MAX_DIGITS + 5)).text).toBe(`0.${'1'.repeat(MAX_DIGITS - 1)}`);
    const negative = [K.sign, ...[...'9'.repeat(MAX_DIGITS + 2)].map(d)];
    expect(run(negative).text).toBe(`-${'9'.repeat(MAX_DIGITS)}`);
  });

  it('ignores non-digit "digit" keys', () => {
    expect(run([d('a')]).text).toBe('0');
  });

  it('backspace deletes the last character and bottoms out at 0', () => {
    expect(run([d('1'), d('2'), K.back]).text).toBe('1');
    expect(run([d('1'), K.dot, K.back]).text).toBe('1');
    expect(run([d('5'), K.back, K.back]).text).toBe('0');
    expect(run([K.sign, d('5'), K.back]).text).toBe('0');
  });

  it('backspace does not edit a computed result', () => {
    const { state } = run('2+3=');
    expect(displayText(press(state, K.back).state)).toBe('5');
  });

  it('toggles the sign of the entry and of results', () => {
    expect(run([d('5'), K.sign]).text).toBe('-5');
    expect(run([d('5'), K.sign, K.sign]).text).toBe('5');
    expect(run([K.sign, d('3')]).text).toBe('-3');
    const { state } = run('2+3=');
    expect(displayText(press(state, K.sign).state)).toBe('-5');
    expect(currentValue(press(run('0+0=').state, K.sign).state)).toBe(0);
  });
});

describe('binary operations', () => {
  it('evaluates a simple expression and shows it', () => {
    const { state, requests, text } = run('12+30=');
    expect(text).toBe('42');
    expect(state.expression).toBe('12 + 30 =');
    expect(requests).toEqual([
      { operation: 'add', operands: [12, 30], kind: 'equals', expression: '12 + 30' },
    ]);
  });

  it('shows the pending operation while the right operand is typed', () => {
    const afterOp = run('12*');
    expect(afterOp.state.expression).toBe('12 ×');
    expect(afterOp.state.awaitingOperand).toBe(true);
    expect(afterOp.text).toBe('12');
    const typing = run('12*3');
    expect(typing.text).toBe('3');
    expect(typing.state.expression).toBe('12 ×');
  });

  it('chains left to right like a pocket calculator', () => {
    const { text, requests } = run('2+3*4=');
    expect(text).toBe('20');
    expect(requests.map((r) => [r.operation, r.kind])).toEqual([
      ['add', 'chain'],
      ['multiply', 'equals'],
    ]);
  });

  it('shows the intermediate result after chaining', () => {
    const { state, text } = run('2+3*');
    expect(text).toBe('5');
    expect(state.expression).toBe('5 ×');
  });

  it('replaces the operator when two are pressed in a row', () => {
    const { requests, text } = run('8+-*2=');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.operation).toBe('multiply');
    expect(text).toBe('16');
    expect(run('8+-').state.expression).toBe('8 −');
  });

  it('uses the displayed value as the right operand when "=" follows an operator', () => {
    expect(run('5*=').text).toBe('25');
  });

  it('ignores "=" without a pending operation', () => {
    const { requests, text } = run('5=');
    expect(requests).toHaveLength(0);
    expect(text).toBe('5');
  });

  it('continues from a result with a new operator', () => {
    const { text, state } = run('2+3=*10=');
    expect(text).toBe('50');
    expect(state.expression).toBe('5 × 10 =');
  });

  it('starts fresh when a digit follows a result', () => {
    const { state, text } = run('2+3=7');
    expect(text).toBe('7');
    expect(state.expression).toBe('');
    expect(state.pendingOp).toBeNull();
  });

  it('starts a negative right operand when ± follows an operator', () => {
    const t = run([d('5'), op('subtract'), K.sign, d('3'), K.eq]);
    expect(t.text).toBe('8');
    expect(t.requests[0]?.expression).toBe('5 − (-3)');
  });

  it('supports power and decimals', () => {
    expect(run('2^10=').text).toBe('1024');
    expect(run('1.5*.2=').text).toBe('0.3');
    expect(run('5.+1=').requests[0]?.expression).toBe('5 + 1');
  });
});

describe('square root and percent', () => {
  it('takes the square root of the current value', () => {
    const { text, state, requests } = run('81r');
    expect(text).toBe('9');
    expect(state.expression).toBe('√81 =');
    expect(requests[0]).toMatchObject({ operation: 'sqrt', operands: [81], kind: 'operand' });
  });

  it('parenthesises negative operands', () => {
    const t = press(run([d('4'), K.sign]).state, K.sqrt);
    expect(t.request?.expression).toBe('√(-4)');
  });

  it('applies √ to the right operand without completing the operation', () => {
    const { text, state } = run('9+16r');
    expect(text).toBe('4');
    expect(state.expression).toBe('9 +');
    expect(state.pendingOp).toBe('add');
    expect(run('9+16r=').text).toBe('13');
  });

  it('after √ on the right operand, another operator chains instead of swapping', () => {
    expect(run('9+16r*2=').text).toBe('26');
  });

  it('treats a standalone percent as /100', () => {
    const { text, requests } = run('25%');
    expect(text).toBe('0.25');
    expect(requests[0]).toMatchObject({ operation: 'percentage', operands: [25, 1] });
  });

  it('treats "a + b%" as b percent of a', () => {
    const { text, requests } = run('200+10%');
    expect(text).toBe('20');
    expect(requests[0]).toMatchObject({ operands: [10, 200], expression: '10% of 200' });
    expect(run('200+10%=').text).toBe('220');
    expect(run('200-10%=').text).toBe('180');
  });

  it('treats "a × b%" as a × b/100', () => {
    expect(run('50*10%=').text).toBe('5');
  });
});

describe('errors', () => {
  const divideRequest: CalcRequest = {
    operation: 'divide',
    operands: [1, 0],
    kind: 'equals',
    expression: '1 ÷ 0',
  };

  it('shows the error and the failed expression', () => {
    const state = fail(divideRequest, 'Cannot divide by zero.');
    expect(displayText(state)).toBe('Cannot divide by zero.');
    expect(state.expression).toBe('1 ÷ 0');
    expect(state.pendingOp).toBeNull();
  });

  it('ignores operators until cleared or a new number is started', () => {
    const errored = fail(divideRequest, 'x');
    for (const key of [op('add'), K.eq, K.sqrt, K.pct, K.sign]) {
      const t = press(errored, key);
      expect(t.state).toBe(errored);
      expect(t.request).toBeUndefined();
    }
  });

  it('recovers on a digit, decimal point, backspace or clear', () => {
    const errored = fail(divideRequest, 'x');
    expect(displayText(press(errored, d('4')).state)).toBe('4');
    expect(displayText(press(errored, K.dot).state)).toBe('0.');
    expect(press(errored, K.back).state).toEqual(initialState);
    expect(press(errored, K.clear).state).toEqual(initialState);
  });
});

describe('loadValue', () => {
  it('loads a value as the current operand, keeping a pending operation', () => {
    const pending = run('10+').state;
    const loaded = loadValue(pending, 5);
    expect(displayText(loaded)).toBe('5');
    expect(loaded.expression).toBe('10 +');
    expect(run('=', loaded).text).toBe('15');
  });

  it('loads into a clean state and clears an error', () => {
    expect(loadValue(initialState, -0)).toMatchObject({ value: 0, expression: '' });
    const errored = fail({ operation: 'sqrt', operands: [-1], kind: 'operand', expression: '√(-1)' }, 'x');
    expect(loadValue(errored, 3)).toEqual({ ...initialState, value: 3 });
  });

  it('AC resets everything', () => {
    expect(press(run('12+3').state, K.clear).state).toEqual(initialState);
  });
});

describe('keyboard mapping', () => {
  it.each([
    ['5', { type: 'digit', digit: '5' }],
    ['.', { type: 'decimal' }],
    [',', { type: 'decimal' }],
    ['+', { type: 'operator', op: 'add' }],
    ['-', { type: 'operator', op: 'subtract' }],
    ['*', { type: 'operator', op: 'multiply' }],
    ['x', { type: 'operator', op: 'multiply' }],
    ['X', { type: 'operator', op: 'multiply' }],
    ['/', { type: 'operator', op: 'divide' }],
    ['^', { type: 'operator', op: 'power' }],
    ['Enter', { type: 'equals' }],
    ['=', { type: 'equals' }],
    ['Backspace', { type: 'backspace' }],
    ['Escape', { type: 'clear' }],
    ['Delete', { type: 'clear' }],
    ['%', { type: 'percent' }],
    ['r', { type: 'sqrt' }],
    ['R', { type: 'sqrt' }],
    ['n', { type: 'sign' }],
    ['N', { type: 'sign' }],
  ])('maps %j', (key, expected) => {
    expect(keyFromKeyboard(key)).toEqual(expected);
  });

  it('ignores unmapped keys', () => {
    expect(keyFromKeyboard('a')).toBeNull();
    expect(keyFromKeyboard('Tab')).toBeNull();
  });

  it('builds stable ids', () => {
    expect(keyId({ type: 'digit', digit: '3' })).toBe('digit-3');
    expect(keyId({ type: 'operator', op: 'add' })).toBe('op-add');
    expect(keyId({ type: 'equals' })).toBe('equals');
  });
});
