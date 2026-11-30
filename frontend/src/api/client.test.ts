import { describe, expect, it, vi } from 'vitest';
import { ApiError, createClient, friendlyMessage } from './client';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('createClient().calculate', () => {
  it('POSTs operands as JSON and returns the parsed result', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(200, { operation: 'add', operands: [2, 3], result: 5 }),
    );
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
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(200, { operation: 'sqrt', operands: [9], result: 3 }),
    );
    await createClient({ baseUrl: '', fetchFn }).calculate('sqrt', [9]);
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/api/v1/operations/sqrt');
  });

  it('maps backend error envelopes to ApiError', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(422, { error: { code: 'division_by_zero', message: 'division by zero' } }),
    );
    const err = await createClient({ fetchFn }).calculate('divide', [1, 0]).catch((e: unknown) => e);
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

  it('propagates aborts unchanged', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(abort);
    await expect(createClient({ fetchFn }).calculate('add', [1, 2])).rejects.toBe(abort);
  });
});

describe('friendlyMessage', () => {
  it('uses friendly copy for known codes', () => {
    expect(friendlyMessage(new ApiError('division_by_zero', 'division by zero', 422))).toBe(
      'Cannot divide by zero.',
    );
  });

  it('falls back to the server message for unknown codes', () => {
    expect(friendlyMessage(new ApiError('weird', 'Weird thing', 400))).toBe('Weird thing');
  });

  it('uses a generic message for non-API errors', () => {
    expect(friendlyMessage(new Error('boom'))).toBe('Something went wrong. Please try again.');
  });
});
