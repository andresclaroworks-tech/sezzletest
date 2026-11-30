export type ParseResult = { ok: true; value: number } | { ok: false; error: string };

// Plain decimal or scientific notation: 12, -3.5, .5, 5., 1e-3, +2E10
const NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/**
 * Parses user input into a finite number. This deliberately rejects things
 * `Number()` would accept (hex, "Infinity", empty string → 0, whitespace-only)
 * so users get a clear message instead of a surprising result.
 *
 * Domain rules (division by zero, negative square roots, ...) are validated
 * by the backend, which is the single source of truth for those.
 */
export function parseOperand(raw: string): ParseResult {
  const text = raw.trim();
  if (text === '') return { ok: false, error: 'Enter a number.' };
  if (!NUMBER_PATTERN.test(text)) return { ok: false, error: 'Not a valid number.' };
  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false, error: 'Number is too large.' };
  return { ok: true, value };
}
