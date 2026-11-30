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
        <p>Every result is computed by the Go REST API!!!</p>
      </header>
      <Calculator client={api} />
    </main>
  );
}
