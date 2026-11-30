import { useMemo } from 'react';
import { createClient, type CalculatorClient } from './api/client';
import { Calculator } from './components/Calculator';

interface Props {
  client?: CalculatorClient;
}

export default function App({ client }: Props) {
  const api = useMemo(() => client ?? createClient(), [client]);
  return (
    <main className="app">
      <header className="app__header">
        <h1>Calculator</h1>
        <p>Type with the keypad or your keyboard. Results come from the Go API.</p>
      </header>
      <Calculator client={api} />
    </main>
  );
}
