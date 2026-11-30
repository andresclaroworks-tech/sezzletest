import { useEffect, useRef, useState } from 'react';
import type { CalculatorClient } from '../api/client';
import { useCalculator } from '../hooks/useCalculator';
import { keyFromKeyboard, keyId } from '../lib/keyboard';
import { Display } from './Display';
import { History } from './History';
import { Keypad } from './Keypad';

interface Props {
  client: CalculatorClient;
}

const FLASH_MS = 120;

function isControlOutsideKeypad(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('button, a, summary, input, textarea, select') !== null &&
    target.closest('[data-keypad]') === null
  );
}

export function Calculator({ client }: Props) {
  const calc = useCalculator(client);
  const { press, paste } = calc;
  const [flashId, setFlashId] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Physical keyboard support, active anywhere on the page.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Leave browser shortcuts (copy/paste/...) and IME composition alone.
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const key = keyFromKeyboard(e.key);
      if (!key) return;
      // Enter on a focused control outside the keypad (a history entry, the
      // shortcuts toggle) must activate that control, not mean "=".
      if (e.key === 'Enter' && isControlOutsideKeypad(e.target)) return;
      // Stops Enter from also "clicking" a focused keypad button, "/" from
      // opening quick-find, etc.
      e.preventDefault();
      void press(key);
      setFlashId(keyId(key));
      clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlashId(null), FLASH_MS);
    };
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text') ?? '';
      e.preventDefault();
      paste(text);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
      clearTimeout(flashTimer.current);
    };
  }, [press, paste]);

  const { state } = calc;
  const activeOp = state.awaitingOperand ? state.pendingOp : null;

  return (
    <div className="calculator">
      <div className="card">
        <Display state={state} loading={calc.loading} />
        {calc.notice && (
          <p className="notice" role="alert">
            {calc.notice}
          </p>
        )}
        <Keypad onPress={(k) => void press(k)} activeOp={activeOp} flashId={flashId} />
      </div>

      <aside className="side">
        <History entries={calc.history} onSelect={calc.load} onClear={calc.clearHistory} />
        <details className="shortcuts">
          <summary>Keyboard shortcuts</summary>
          <dl>
            <dt>0–9 .</dt>
            <dd>Numbers</dd>
            <dt>+ − * / ^</dt>
            <dd>Operators</dd>
            <dt>Enter or =</dt>
            <dd>Calculate</dd>
            <dt>Backspace</dt>
            <dd>Delete last digit</dd>
            <dt>Esc</dt>
            <dd>Clear all</dd>
            <dt>% r n</dt>
            <dd>Percent, square root, ±</dd>
            <dt>Ctrl/⌘ + V</dt>
            <dd>Paste a number</dd>
          </dl>
        </details>
      </aside>
    </div>
  );
}
