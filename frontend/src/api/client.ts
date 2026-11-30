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

/**
 * User-facing copy, keyed by error code. Server messages are written for
 * developers, so they are never shown to users verbatim.
 */
const FRIENDLY_MESSAGES: Record<string, string> = {
  // Domain errors: the calculation itself has no answer.
  division_by_zero: 'Cannot divide by zero.',
  negative_square_root: 'Cannot take the square root of a negative number.',
  undefined_result: 'The result is not a real number.',
  result_out_of_range: 'The result is too large to represent.',
  // Transport errors: the calculation may succeed if retried.
  network_error: "Can't reach the calculator service. Check your connection and try again.",
  timeout: 'The calculator service took too long to respond. Try again.',
  invalid_response: 'The calculator service sent an unexpected response. Try again.',
};

export function friendlyMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Something went wrong. Try again.';
  const known = FRIENDLY_MESSAGES[err.code];
  if (known) return known;
  if (err.status >= 500) return 'The calculator service is having trouble. Try again in a moment.';
  // Any other 4xx means the request itself was rejected (a client bug, since
  // the keypad only produces valid numbers); don't leak the technical detail.
  return "That calculation couldn't be processed.";
}

/**
 * True when the failure says nothing about the calculation itself (network
 * down, timeout, server error), so the user's input should be kept for a retry.
 */
export function isRetryable(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true;
  return err.status === 0 || err.status >= 500 || err.code === 'invalid_response';
}

export const DEFAULT_TIMEOUT_MS = 10_000;

export interface ClientOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
  /** Abort requests that take longer than this. */
  timeoutMs?: number;
}

export function createClient({
  baseUrl = import.meta.env.VITE_API_BASE_URL ?? '',
  fetchFn = (...args) => globalThis.fetch(...args),
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: ClientOptions = {}) {
  const root = baseUrl.replace(/\/+$/, '');

  async function calculate(
    operation: OperationName,
    operands: number[],
    signal?: AbortSignal,
  ): Promise<CalculationResponse> {
    const timeout = AbortSignal.timeout(timeoutMs);
    let response: Response;
    try {
      response = await fetchFn(`${root}/api/v1/operations/${encodeURIComponent(operation)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operands }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (err) {
      if (signal?.aborted) throw err; // cancelled by the caller: not an error to report
      if (timeout.aborted) {
        throw new ApiError('timeout', `No response within ${timeoutMs} ms.`, 0);
      }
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

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function isErrorResponse(v: unknown): v is ErrorResponse {
  return (
    isRecord(v) &&
    isRecord(v.error) &&
    typeof v.error.code === 'string' &&
    typeof v.error.message === 'string'
  );
}

function isCalculationResponse(v: unknown): v is CalculationResponse {
  return isRecord(v) && typeof v.result === 'number';
}
