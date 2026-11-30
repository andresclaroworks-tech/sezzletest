import type { Key } from './keypad';

/**
 * Maps a KeyboardEvent.key value to a keypad key, or null if unmapped.
 *
 *   0-9 . ,            digits / decimal point
 *   + - * x / ^        operators
 *   Enter =            equals
 *   Backspace          delete last digit
 *   Escape Delete      clear (AC)
 *   %                  percent
 *   r                  square root
 *   n                  toggle sign (±)
 */
export function keyFromKeyboard(key: string): Key | null {
  if (/^[0-9]$/.test(key)) return { type: 'digit', digit: key };
  switch (key) {
    case '.':
    case ',':
      return { type: 'decimal' };
    case '+':
      return { type: 'operator', op: 'add' };
    case '-':
      return { type: 'operator', op: 'subtract' };
    case '*':
    case 'x':
    case 'X':
      return { type: 'operator', op: 'multiply' };
    case '/':
      return { type: 'operator', op: 'divide' };
    case '^':
      return { type: 'operator', op: 'power' };
    case 'Enter':
    case '=':
      return { type: 'equals' };
    case 'Backspace':
      return { type: 'backspace' };
    case 'Escape':
    case 'Delete':
      return { type: 'clear' };
    case '%':
      return { type: 'percent' };
    case 'r':
    case 'R':
      return { type: 'sqrt' };
    case 'n':
    case 'N':
      return { type: 'sign' };
    default:
      return null;
  }
}

/** Stable id for a key, used to match keyboard presses to on-screen buttons. */
export function keyId(key: Key): string {
  switch (key.type) {
    case 'digit':
      return `digit-${key.digit}`;
    case 'operator':
      return `op-${key.op}`;
    default:
      return key.type;
  }
}
