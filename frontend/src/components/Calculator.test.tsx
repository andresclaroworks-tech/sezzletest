import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ApiError, type CalculatorClient, type CalculationResponse } from '../api/client';
import { HISTORY_LIMIT } from '../hooks/useCalculator';
import type { OperationName } from '../lib/operations';

type CalculateFn = CalculatorClient['calculate'];

/** In-memory stand-in for the Go API, including its domain errors. */
async function fakeBackend(operation: OperationName, operands: number[]): Promise<CalculationResponse> {
  const [a = 0, b = 0] = operands;
  const results: Record<OperationName, () => number> = {
    add: () => a + b,
    subtract: () => a - b,
    multiply: () => a * b,
    divide: () => {
      if (b === 0) throw new ApiError('division_by_zero', 'division by zero', 422);
      return a / b;
    },
    power: () => a ** b,
    sqrt: () => {
      if (a < 0) throw new ApiError('negative_square_root', 'negative', 422);
      return Math.sqrt(a);
    },
    percentage: () => (a / 100) * b,
  };
  return { operation, operands, result: results[operation]() };
}

function setup(impl: CalculateFn = fakeBackend) {
  const calculate = vi.fn<CalculateFn>(impl);
  const user = userEvent.setup();
  render(<App client={{ calculate }} />);
  const click = async (...labels: string[]) => {
    for (const label of labels) await user.click(screen.getByRole('button', { name: label }));
  };
  return { calculate, user, click };
}

/** Simulates Ctrl/⌘+V with the given clipboard text. */
function dispatchPaste(text: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
    clipboardData: { getData: () => string };
  };
  event.clipboardData = { getData: () => text };
  act(() => {
    window.dispatchEvent(event);
  });
}

const display = () => screen.getByTestId('display');
const expression = () => screen.getByTestId('expression');

describe('Calculator keypad', () => {
  it('computes via the API when keys are clicked', async () => {
    const { calculate, click } = setup();

    await click('1', '2', 'Add', '3', '0');
    expect(display()).toHaveTextContent('30');
    expect(expression()).toHaveTextContent('12 +');

    await click('Equals');
    expect(calculate).toHaveBeenCalledWith('add', [12, 30], expect.any(AbortSignal));
    expect(
      await screen.findByText('12 + 30 =', { selector: '[data-testid="expression"]' }),
    ).toBeInTheDocument();
    expect(display()).toHaveTextContent('42');
  });

  it('highlights the armed operator', async () => {
    const { click } = setup();
    await click('5', 'Multiply');
    expect(screen.getByRole('button', { name: 'Multiply' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Add' })).toHaveAttribute('aria-pressed', 'false');
    await click('2');
    expect(screen.getByRole('button', { name: 'Multiply' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('supports the full keyboard', async () => {
    const { calculate, user } = setup();

    await user.keyboard('2+3*4{Enter}');
    expect(calculate).toHaveBeenNthCalledWith(1, 'add', [2, 3], expect.any(AbortSignal));
    expect(calculate).toHaveBeenNthCalledWith(2, 'multiply', [5, 4], expect.any(AbortSignal));
    expect(display()).toHaveTextContent('20');

    await user.keyboard('{Escape}');
    expect(display()).toHaveTextContent('0');

    await user.keyboard('81r');
    expect(display()).toHaveTextContent('9');

    await user.keyboard('{Escape}1.5{Backspace}');
    expect(display()).toHaveTextContent('1.');
  });

  it('shrinks the display font as numbers get longer', async () => {
    const { user } = setup();
    await user.keyboard('1234567890');
    expect(display()).toHaveClass('display__value--md');
    await user.keyboard('123');
    expect(display()).toHaveClass('display__value--sm');
    await user.keyboard('{Escape}n123456789012345.');
    expect(display()).toHaveTextContent('-123456789012345.');
    expect(display()).toHaveClass('display__value--xs');
  });

  it('leaves modified shortcuts to the browser', async () => {
    const { user } = setup();
    await user.keyboard('{Control>}5{/Control}');
    expect(display()).toHaveTextContent('0');
  });

  it('Enter computes even when a digit button has focus', async () => {
    const { user, click } = setup();
    await click('2', 'Add', '2');
    expect(screen.getByRole('button', { name: '2' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(display()).toHaveTextContent('4');
  });

  it('handles square root, percent and sign keys', async () => {
    const { click } = setup();
    await click('2', '0', '0', 'Add', '1', '0', 'Percent');
    expect(display()).toHaveTextContent('20');
    await click('Equals');
    expect(display()).toHaveTextContent('220');

    await click('All clear', '9', 'Toggle sign', 'Toggle sign', 'Square root');
    expect(display()).toHaveTextContent('3');
  });

  it('shows friendly backend errors and recovers on the next number', async () => {
    const { click } = setup();
    await click('1', 'Divide', '0', 'Equals');

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot divide by zero.');
    expect(expression()).toHaveTextContent('1 ÷ 0');

    await click('Add'); // ignored while showing an error
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await click('7');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(display()).toHaveTextContent('7');
  });

  it('keeps the calculation on a network failure so the user can retry', async () => {
    let failNext = true;
    const { calculate, click } = setup(async (operation, operands) => {
      if (failNext) {
        failNext = false;
        throw new ApiError('network_error', 'Could not reach the calculator service.', 0);
      }
      return fakeBackend(operation, operands);
    });

    await click('1', '2', 'Multiply', '3', 'Equals');
    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the calculator service.");
    // Nothing was lost: same operand, same pending operation.
    expect(display()).toHaveTextContent('3');
    expect(expression()).toHaveTextContent('12 ×');

    await click('Equals');
    expect(calculate).toHaveBeenCalledTimes(2);
    expect(display()).toHaveTextContent('36');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the calculation on a server error and hides technical details', async () => {
    const { click } = setup(async () => {
      throw new ApiError('http_error', 'Request failed with status 502.', 502);
    });
    await click('9', 'Square root');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The calculator service is having trouble. Try again in a moment.');
    expect(alert).not.toHaveTextContent('502');
    expect(display()).toHaveTextContent('9');
  });

  it('resets after a rejected request, without leaking the server message', async () => {
    const { click } = setup(async () => {
      throw new ApiError('invalid_operand', 'field "operands" must be an array of numbers', 400);
    });
    await click('5', 'Add', '1', 'Equals');
    expect(await screen.findByRole('alert')).toHaveTextContent("That calculation couldn't be processed.");
    expect(screen.getByRole('alert')).not.toHaveTextContent('operands');
  });

  it('ignores keys while a request is in flight, except AC', async () => {
    let resolve!: (v: CalculationResponse) => void;
    const { calculate, click } = setup(() => new Promise((r) => (resolve = r)));

    await click('4', 'Add', '4', 'Equals');
    expect(screen.getByTestId('display').closest('.display')).toHaveAttribute('aria-busy', 'true');

    await click('9', 'Multiply');
    expect(calculate).toHaveBeenCalledTimes(1);

    await act(async () => resolve({ operation: 'add', operands: [4, 4], result: 8 }));
    expect(display()).toHaveTextContent('8');

    // AC during a request aborts it and unlocks the keypad at once, even though
    // this fake client ignores the abort; the late result is discarded.
    await click('Square root');
    await click('All clear');
    expect(screen.getByTestId('display').closest('.display')).toHaveAttribute('aria-busy', 'false');
    await click('7');
    expect(display()).toHaveTextContent('7');
    await act(async () => resolve({ operation: 'sqrt', operands: [8], result: 2.83 }));
    expect(display()).toHaveTextContent('7');
  });

  it('asks the user to wait when pasting during a calculation', async () => {
    const { click } = setup(() => new Promise(() => {}));
    await click('4', 'Square root');
    dispatchPaste('12');
    expect(screen.getByRole('alert')).toHaveTextContent('Wait for the current calculation to finish');
    expect(display()).toHaveTextContent('4');
  });

  it('Enter activates focused controls outside the keypad instead of computing', async () => {
    const { calculate, user } = setup();
    await user.keyboard('2+3=');
    const history = screen.getByRole('region', { name: 'History' });
    await user.keyboard('9*');

    within(history)
      .getByRole('button', { name: /^2 \+ 3 =/ })
      .focus();
    await user.keyboard('{Enter}');
    expect(calculate).toHaveBeenCalledTimes(1); // Enter did not mean "="
    expect(display()).toHaveTextContent('5'); // ...it loaded the history entry

    // fireEvent returns false when a handler called preventDefault(). Outside
    // the keypad the browser's own Enter behaviour (e.g. opening <summary>) must
    // survive; on a keypad button it is suppressed so Enter means "=".
    expect(fireEvent.keyDown(screen.getByText('Keyboard shortcuts'), { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(screen.getByRole('button', { name: '7' }), { key: 'Enter' })).toBe(false);
  });

  it('records history; clicking an entry reuses its result', async () => {
    const { user, click } = setup();
    const history = screen.getByRole('region', { name: 'History' });
    expect(within(history).getByText('Your calculations will appear here.')).toBeInTheDocument();

    for (let i = 1; i <= HISTORY_LIMIT + 2; i++) {
      await user.keyboard(`${i}+1=`);
    }
    const items = within(history).getAllByRole('listitem');
    expect(items).toHaveLength(HISTORY_LIMIT);
    expect(items[0]).toHaveTextContent(`${HISTORY_LIMIT + 2} + 1 =${HISTORY_LIMIT + 3}`);

    await user.keyboard('{Escape}10*');
    await user.click(within(history).getByRole('button', { name: /^5 \+ 1 =/ }));
    expect(display()).toHaveTextContent('6');
    await click('Equals');
    expect(display()).toHaveTextContent('60');

    await user.click(within(history).getByRole('button', { name: 'Clear' }));
    expect(within(history).queryAllByRole('listitem')).toHaveLength(0);
  });

  it('pastes valid numbers and explains invalid ones', async () => {
    setup();

    dispatchPaste(' 1234.5 ');
    expect(display()).toHaveTextContent('1234.5');

    dispatchPaste('hello world, not a number');
    expect(screen.getByRole('alert')).toHaveTextContent(
      `Can't paste "hello world, not a n…": not a valid number.`,
    );
    expect(display()).toHaveTextContent('1234.5');

    dispatchPaste('1e400');
    expect(screen.getByRole('alert')).toHaveTextContent('number is too large.');

    dispatchPaste('   ');
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing to paste: the clipboard has no text.');

    fireEvent.keyDown(window, { key: '1' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ignores key events that are part of IME composition', () => {
    setup();
    fireEvent.keyDown(window, { key: '5', isComposing: true });
    expect(display()).toHaveTextContent('0');
  });
});
