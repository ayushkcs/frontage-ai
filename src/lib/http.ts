/** Hardened fetch: bounded time, bounded retries, readable failures. */

export class UpstreamError extends Error {
  constructor(
    readonly service: string,
    readonly status: number,
    message: string,
  ) {
    super(`${service} responded ${status}: ${message}`);
    this.name = 'UpstreamError';
  }
}

interface RequestOptions extends RequestInit {
  /** Label used in error messages and logs. */
  service: string;
  timeoutMs?: number;
  retries?: number;
}

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);

async function request(url: string, options: RequestOptions): Promise<Response> {
  const { service, timeoutMs = 20_000, retries = 2, ...init } = options;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await delay(250 * 2 ** (attempt - 1));

    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return response;

      const body = await response.text().catch(() => '');
      lastError = new UpstreamError(service, response.status, body.slice(0, 300));
      if (!RETRYABLE.has(response.status)) throw lastError;
    } catch (error) {
      if (error instanceof UpstreamError && !RETRYABLE.has(error.status)) throw error;
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw lastError ?? new Error(`${service} failed`);
}

export async function getJson<T>(url: string, options: RequestOptions): Promise<T> {
  return (await request(url, options)).json() as Promise<T>;
}

export async function postJson<T>(
  url: string,
  body: unknown,
  options: RequestOptions,
): Promise<T> {
  const response = await request(url, {
    ...options,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...options.headers },
    body: JSON.stringify(body),
  });
  return response.json() as Promise<T>;
}

export async function getBytes(
  url: string,
  options: RequestOptions,
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const response = await request(url, options);
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get('content-type') ?? 'application/octet-stream',
  };
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs tasks with bounded concurrency, preserving input order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]!, index);
    }
  });

  await Promise.all(workers);
  return results;
}
