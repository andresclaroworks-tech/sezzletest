import { displayText, type CalcState } from '../lib/keypad';

interface Props {
  state: CalcState;
  loading: boolean;
}

/** Shrinks the main number as it gets longer so it always fits. */
function sizeClass(text: string): string {
  if (text.length > 16) return 'display__value--xs';
  if (text.length > 12) return 'display__value--sm';
  if (text.length > 9) return 'display__value--md';
  return '';
}

export function Display({ state, loading }: Props) {
  const text = displayText(state);
  return (
    <div className={`display${loading ? ' display--loading' : ''}`} aria-busy={loading}>
      <p className="display__expression" data-testid="expression">
        {state.expression || ' '}
      </p>
      {state.error ? (
        <p className="display__value display__value--error display__value--sm" role="alert">
          {text}
        </p>
      ) : (
        <output className={`display__value ${sizeClass(text)}`} data-testid="display" aria-live="polite">
          {text}
        </output>
      )}
    </div>
  );
}
