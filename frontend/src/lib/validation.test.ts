import { describe, expect, it } from 'vitest';
import { parseOperand } from './validation';

describe('parseOperand', () => {
  it.each([
    ['42', 42],
    ['-3.5', -3.5],
    ['+7', 7],
    ['.5', 0.5],
    ['5.', 5],
    ['1e3', 1000],
    ['2.5E-2', 0.025],
    ['  12  ', 12],
    ['0', 0],
  ])('accepts %j', (input, expected) => {
    expect(parseOperand(input)).toEqual({ ok: true, value: expected });
  });

  it.each([
    ['', 'Enter a number.'],
    ['   ', 'Enter a number.'],
    ['abc', 'Not a valid number.'],
    ['1,000', 'Not a valid number.'],
    ['0x10', 'Not a valid number.'],
    ['Infinity', 'Not a valid number.'],
    ['NaN', 'Not a valid number.'],
    ['1.2.3', 'Not a valid number.'],
    ['--1', 'Not a valid number.'],
    ['.', 'Not a valid number.'],
    ['1e', 'Not a valid number.'],
    ['1e400', 'Number is too large.'],
  ])('rejects %j', (input, error) => {
    expect(parseOperand(input)).toEqual({ ok: false, error });
  });
});
