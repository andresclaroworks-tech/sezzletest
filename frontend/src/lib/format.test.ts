import { describe, expect, it } from 'vitest';
import { formatResult } from './format';

describe('formatResult', () => {
  it.each([
    [0, '0'],
    [-0, '0'],
    [42, '42'],
    [-2.5, '-2.5'],
    [0.1 + 0.2, '0.3'],
    [1 / 3, '0.333333333333'],
    [123456789012, '123456789012'],
    [1e20, '1e+20'],
    [1.2345e20, '1.2345e+20'],
    [1.5e-12, '1.5e-12'],
    [Infinity, 'Infinity'],
  ])('formats %d as %s', (value, expected) => {
    expect(formatResult(value)).toBe(expected);
  });
});
