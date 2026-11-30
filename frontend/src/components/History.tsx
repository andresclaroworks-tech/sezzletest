import { formatResult } from '../lib/format';
import type { HistoryEntry } from '../hooks/useCalculator';

interface Props {
  entries: HistoryEntry[];
  onSelect: (result: number) => void;
  onClear: () => void;
}

export function History({ entries, onSelect, onClear }: Props) {
  return (
    <section className="history" aria-label="History">
      <header className="history__header">
        <h2>History</h2>
        {entries.length > 0 && (
          <button type="button" className="link-button" onClick={onClear}>
            Clear
          </button>
        )}
      </header>
      {entries.length === 0 ? (
        <p className="history__empty">Your calculations will appear here.</p>
      ) : (
        <ol className="history__list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className="history__item"
                onClick={() => onSelect(entry.result)}
                title="Use this result"
              >
                <span className="history__expression">{entry.expression} =</span>
                <span className="history__result">{formatResult(entry.result)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
