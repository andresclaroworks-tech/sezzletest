import { describe, expect, it, vi } from 'vitest';
import { ApiError, createClient, friendlyMessage, isRetryable } from './client';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('createClient().calculate', () => {
  it('POSTs operands as JSON and returns the parsed result', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(200, { operation: 'add', operands: [2, 3], result: 5 }));
    const client = createClient({ baseUrl: 'http://api.test/', fetchFn });

    await expect(client.calculate('add', [2, 3])).resolves.toEqual({
      operation: 'add',
      operands: [2, 3],
      result: 5,
    });

    expect(fetchFn).toHaveBeenCalledWith(
      'http://api.test/api/v1/operations/add',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operands: [2, 3] }),
      }),
    );
  });

  it('defaults to a same-origin relative URL', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(200, { operation: 'sqrt', operands: [9], result: 3 }));
    await createClient({ baseUrl: '', fetchFn }).calculate('sqrt', [9]);
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/api/v1/operations/sqrt');
  });

  it('maps backend error envelopes to ApiError', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        jsonResponse(422, { error: { code: 'division_by_zero', message: 'division by zero' } }),
      );
    const err = await createClient({ fetchFn })
      .calculate('divide', [1, 0])
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ code: 'division_by_zero', status: 422 });
  });

  it('handles non-JSON error responses', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response('Bad Gateway', { status: 502 }));
    await expect(createClient({ fetchFn }).calculate('add', [1, 2])).rejects.toMatchObject({
      code: 'http_error',
      status: 502,
    });
  });

  it('rejects malformed success payloads', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { nope: true }));
    await expect(createClient({ fetchFn }).calculate('add', [1, 2])).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });

  it('wraps network failures', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(createClient({ fetchFn }).calculate('add', [1, 2])).rejects.toMatchObject({
      code: 'network_error',
      status: 0,
    });
  });

  it('propagates caller aborts unchanged', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(abort);
    const controller = new AbortController();
    controller.abort();
    await expect(createClient({ fetchFn }).calculate('add', [1, 2], controller.signal)).rejects.toBe(abort);
  });

  it('treats an abort the caller did not ask for as a network error', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new DOMException('aborted', 'AbortError'));
    await expect(createClient({ fetchFn }).calculate('add', [1, 2])).rejects.toMatchObject({
      code: 'network_error',
    });
  });
});

describe('friendlyMessage', () => {
  it('uses friendly copy for known codes', () => {
    expect(friendlyMessage(new ApiError('division_by_zero', 'division by zero', 422))).toBe(
      'Cannot divide by zero.',
    );
  });

  it('uses friendly copy for transport failures', () => {
    expect(friendlyMessage(new ApiError('network_error', 'x', 0))).toMatch(
      /^Can't reach the calculator service/,
    );
    expect(friendlyMessage(new ApiError('timeout', 'x', 0))).toMatch(/took too long/);
    expect(friendlyMessage(new ApiError('invalid_response', 'x', 200))).toMatch(/unexpected response/);
  });

  it('never shows technical server messages for unknown codes', () => {
    const technical = 'field "operands" must be an array of numbers';
    expect(friendlyMessage(new ApiError('invalid_operand', technical, 400))).toBe(
      "That calculation couldn't be processed.",
    );
    expect(friendlyMessage(new ApiError('http_error', 'Request failed with status 502.', 502))).toBe(
      'The calculator service is having trouble. Try again in a moment.',
    );
  });

  it('uses a generic message for non-API errors', () => {
    expect(friendlyMessage(new Error('boom'))).toBe('Something went wrong. Try again.');
  });
});

describe('isRetryable', () => {
  it.each([
    [new ApiError('network_error', '', 0), true],
    [new ApiError('timeout', '', 0), true],
    [new ApiError('http_error', '', 502), true],
    [new ApiError('internal_error', '', 500), true],
    [new ApiError('invalid_response', '', 200), true],
    [new Error('unexpected'), true],
    [new ApiError('division_by_zero', '', 422), false],
    [new ApiError('invalid_operand', '', 400), false],
  ])('%o → %s', (err, expected) => {
    expect(isRetryable(err)).toBe(expected);
  });
});

describe('timeouts', () => {
  /** A fetch that never answers, but rejects like the real one when aborted. */
  const hangingFetch: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    });

  it('gives up after timeoutMs with a timeout error', async () => {
    const client = createClient({ fetchFn: hangingFetch, timeoutMs: 20 });
    await expect(client.calculate('add', [1, 2])).rejects.toMatchObject({ code: 'timeout', status: 0 });
  });

  it('still lets the caller cancel before the timeout', async () => {
    const client = createClient({ fetchFn: hangingFetch, timeoutMs: 5_000 });
    const controller = new AbortController();
    const pending = client.calculate('add', [1, 2], controller.signal);
    controller.abort();
    await expect(pending).rejects.not.toBeInstanceOf(ApiError);
  });
});
