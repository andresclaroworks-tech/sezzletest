const SIGNIFICANT_DIGITS = 12;

/**
 * Formats a numeric result for display. Rounds to 12 significant digits to
 * hide binary floating-point noise (0.1 + 0.2 → "0.3") and switches to
 * scientific notation for very large or very small magnitudes.
 */
export function formatResult(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (value === 0) return '0';

  const rounded = Number(value.toPrecision(SIGNIFICANT_DIGITS));
  const abs = Math.abs(rounded);
  if (abs >= 1e15 || abs < 1e-9) {
    // "1.23450000000e+20" → "1.2345e+20"
    return rounded.toExponential(SIGNIFICANT_DIGITS - 1).replace(/\.?0+e/, 'e');
  }
  return String(rounded);
}
