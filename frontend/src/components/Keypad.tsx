import { keyId } from '../lib/keyboard';
import type { Key } from '../lib/keypad';
import type { BinaryOp } from '../lib/operations';

interface KeyDef {
  key: Key;
  label: string;
  ariaLabel: string;
  variant: 'digit' | 'fn' | 'op' | 'equals';
  className?: string;
}

const digit = (d: string): KeyDef => ({
  key: { type: 'digit', digit: d },
  label: d,
  ariaLabel: d,
  variant: 'digit',
});
const op = (o: BinaryOp, label: string, ariaLabel: string): KeyDef => ({
  key: { type: 'operator', op: o },
  label,
  ariaLabel,
  variant: 'op',
});

// 4-column grid; "=" spans two rows and "0" spans two columns.
const KEYS: KeyDef[] = [
  { key: { type: 'clear' }, label: 'AC', ariaLabel: 'All clear', variant: 'fn' },
  { key: { type: 'backspace' }, label: '⌫', ariaLabel: 'Backspace', variant: 'fn' },
  { key: { type: 'percent' }, label: '%', ariaLabel: 'Percent', variant: 'fn' },
  op('divide', '÷', 'Divide'),

  { key: { type: 'sqrt' }, label: '√', ariaLabel: 'Square root', variant: 'fn' },
  op('power', 'xʸ', 'Power'),
  { key: { type: 'sign' }, label: '±', ariaLabel: 'Toggle sign', variant: 'fn' },
  op('multiply', '×', 'Multiply'),

  digit('7'),
  digit('8'),
  digit('9'),
  op('subtract', '−', 'Subtract'),
  digit('4'),
  digit('5'),
  digit('6'),
  op('add', '+', 'Add'),
  digit('1'),
  digit('2'),
  digit('3'),
  { key: { type: 'equals' }, label: '=', ariaLabel: 'Equals', variant: 'equals', className: 'key--tall' },
  { ...digit('0'), className: 'key--wide' },
  { key: { type: 'decimal' }, label: '.', ariaLabel: 'Decimal point', variant: 'digit' },
];

interface Props {
  onPress: (key: Key) => void;
  /** Operator to highlight as "armed" (waiting for its right-hand operand). */
  activeOp: BinaryOp | null;
  /** Id of a key to flash, mirroring a physical keyboard press. */
  flashId: string | null;
}

export function Keypad({ onPress, activeOp, flashId }: Props) {
  return (
    <div className="keypad" role="group" aria-label="Keypad" data-keypad>
      {KEYS.map((def) => {
        const id = keyId(def.key);
        const isOp = def.key.type === 'operator';
        const active = def.key.type === 'operator' && def.key.op === activeOp;
        const classes = [
          'key',
          `key--${def.variant}`,
          def.className,
          active && 'key--active',
          flashId === id && 'key--flash',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <button
            key={id}
            type="button"
            className={classes}
            aria-label={def.ariaLabel}
            aria-pressed={isOp ? active : undefined}
            onClick={() => onPress(def.key)}
          >
            {def.label}
          </button>
        );
      })}
    </div>
  );
}
