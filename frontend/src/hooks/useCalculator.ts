import { useCallback, useEffect, useRef, useState } from 'react';
import { friendlyMessage, isRetryable, type CalculatorClient } from '../api/client';
import {
  fail,
  initialState,
  loadValue,
  press as transition,
  resolve,
  type CalcState,
  type Key,
} from '../lib/keypad';
import { parseOperand } from '../lib/validation';

export const HISTORY_LIMIT = 10;

export interface HistoryEntry {
  id: number;
  expression: string;
  result: number;
}

/**
 * Connects the pure keypad state machine to the backend: runs the requests
 * it emits, feeds results back, and records history.
 */
export function useCalculator(client: CalculatorClient) {
  const [state, setState] = useState<CalcState>(initialState);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Refs so that rapid key presses (and the global keyboard listener) always
  // see the latest state rather than a stale render's closure.
  const stateRef = useRef(state);
  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const nextId = useRef(1);

  useEffect(() => () => abortRef.current?.abort(), []);

  const commit = useCallback((next: CalcState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const press = useCallback(
    async (key: Key) => {
      // Keys pressed while a calculation is in flight are ignored, except AC,
      // which cancels it and unlocks the keypad straight away (without waiting
      // for the cancelled request to settle).
      if (busyRef.current) {
        if (key.type !== 'clear') return;
        abortRef.current?.abort();
        abortRef.current = null;
        busyRef.current = false;
        setLoading(false);
      }
      setNotice(null);

      const { state: next, request } = transition(stateRef.current, key);
      commit(next);
      if (!request) return;

      const controller = new AbortController();
      abortRef.current = controller;
      busyRef.current = true;
      setLoading(true);
      try {
        const { result } = await client.calculate(request.operation, request.operands, controller.signal);
        if (controller.signal.aborted) return;
        commit(resolve(stateRef.current, request, result));
        setHistory((prev) =>
          [{ id: nextId.current++, expression: request.expression, result }, ...prev].slice(0, HISTORY_LIMIT),
        );
      } catch (err) {
        if (controller.signal.aborted) return;
        if (isRetryable(err)) {
          // Nothing is wrong with the calculation, so keep it intact: the user
          // can simply press the same key again.
          setNotice(friendlyMessage(err));
        } else {
          // The calculation has no answer (e.g. ÷ 0): show it and start over.
          commit(fail(request, friendlyMessage(err)));
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          busyRef.current = false;
          setLoading(false);
        }
      }
    },
    [client, commit],
  );

  const load = useCallback(
    (value: number) => {
      if (busyRef.current) return;
      setNotice(null);
      commit(loadValue(stateRef.current, value));
    },
    [commit],
  );

  /** Validates pasted text and, if it is a number, loads it as the current operand. */
  const paste = useCallback(
    (text: string) => {
      if (busyRef.current) {
        setNotice('Wait for the current calculation to finish, then paste again.');
        return;
      }
      const trimmed = text.trim();
      if (trimmed === '') {
        setNotice('Nothing to paste: the clipboard has no text.');
        return;
      }
      const parsed = parseOperand(trimmed);
      if (parsed.ok) load(parsed.value);
      else setNotice(`Can't paste "${truncate(trimmed, 20)}": ${parsed.error.toLowerCase()}`);
    },
    [load],
  );

  return {
    state,
    loading,
    history,
    notice,
    press,
    load,
    paste,
    clearHistory: useCallback(() => setHistory([]), []),
  };
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
