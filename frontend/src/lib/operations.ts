/** Operation names understood by the backend (`POST /api/v1/operations/{name}`). */
export type OperationName =
  | 'add'
  | 'subtract'
  | 'multiply'
  | 'divide'
  | 'power'
  | 'sqrt'
  | 'percentage';

/** Operations entered infix-style on the keypad: `a <op> b`. */
export type BinaryOp = Extract<OperationName, 'add' | 'subtract' | 'multiply' | 'divide' | 'power'>;

export const OP_SYMBOL: Record<BinaryOp, string> = {
  add: '+',
  subtract: '−',
  multiply: '×',
  divide: '÷',
  power: '^',
};
