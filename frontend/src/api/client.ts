import type { OperationName } from '../lib/operations';

export interface CalculationResponse {
  operation: OperationName;
  operands: number[];
  result: number;
}

interface ErrorResponse {
  error: { code: string; message: string };
}

/** Error raised for any failed API call, carrying the backend's error code. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

/** User-facing copy for known backend error codes. */
const FRIENDLY_MESSAGES: Record<string, string> = {
  division_by_zero: 'Cannot divide by zero.',
  negative_square_root: 'Cannot take the square root of a negative number.',
  undefined_result: 'The result is not a real number.',
  result_out_of_range: 'The result is too large to represent.',
};

export function friendlyMessage(err: unknown): string {
  if (err instanceof ApiError) return FRIENDLY_MESSAGES[err.code] ?? err.message;
  return 'Something went wrong. Please try again.';
}

export interface ClientOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export function createClient({
  baseUrl = import.meta.env.VITE_API_BASE_URL ?? '',
  fetchFn = (...args) => globalThis.fetch(...args),
}: ClientOptions = {}) {
  const root = baseUrl.replace(/\/+$/, '');

  async function calculate(
    operation: OperationName,
    operands: number[],
    signal?: AbortSignal,
  ): Promise<CalculationResponse> {
    let response: Response;
    try {
      response = await fetchFn(`${root}/api/v1/operations/${encodeURIComponent(operation)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operands }),
        signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw new ApiError('network_error', 'Could not reach the calculator service.', 0);
    }

    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      if (isErrorResponse(body)) {
        throw new ApiError(body.error.code, body.error.message, response.status);
      }
      throw new ApiError('http_error', `Request failed with status ${response.status}.`, response.status);
    }
    if (!isCalculationResponse(body)) {
      throw new ApiError('invalid_response', 'The server returned an unexpected response.', response.status);
    }
    return body;
  }

  return { calculate };
}

export type CalculatorClient = ReturnType<typeof createClient>;

function isErrorResponse(v: unknown): v is ErrorResponse {
  if (typeof v !== 'object' || v === null || !('error' in v)) return false;
  const e = (v as { error: unknown }).error;
  return (
    typeof e === 'object' &&
    e !== null &&
    typeof (e as Record<string, unknown>).code === 'string' &&
    typeof (e as Record<string, unknown>).message === 'string'
  );
}

function isCalculationResponse(v: unknown): v is CalculationResponse {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as Record<string, unknown>).result === 'number'
  );
}
