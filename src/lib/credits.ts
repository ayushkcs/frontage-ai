/**
 * Recognising an exhausted AI Gateway balance.
 *
 * The gateway has no dedicated error class for this: it arrives as a generic
 * GatewayError carrying HTTP 402 and the provider's message, sometimes wrapped
 * in the AI SDK's RetryError. Treating it as an ordinary generation failure
 * would reject every remaining venue one by one, so the pipeline stops the run
 * instead and the interface says why.
 */

const CREDIT_MESSAGE =
  /insufficient[\s_-]*(funds|credits?|balance)|out of credits|no (remaining )?credits|credits? (balance|limit|exhausted|depleted)|payment required|top[\s-]?up|billing/i;

export class OutOfCreditsError extends Error {
  constructor(cause?: unknown) {
    super('AI Gateway is out of credits');
    this.name = 'OutOfCreditsError';
    this.cause = cause;
  }
}

/** True when the error, or anything it wraps, is a credits/payment failure. */
export function isOutOfCredits(error: unknown, depth = 0): boolean {
  if (depth > 5 || error === null || typeof error !== 'object') return false;
  if (error instanceof OutOfCreditsError) return true;

  const candidate = error as {
    statusCode?: unknown;
    message?: unknown;
    cause?: unknown;
    lastError?: unknown;
    errors?: unknown;
  };

  if (candidate.statusCode === 402) return true;
  if (typeof candidate.message === 'string' && CREDIT_MESSAGE.test(candidate.message)) return true;

  const nested = [
    candidate.cause,
    candidate.lastError,
    ...(Array.isArray(candidate.errors) ? candidate.errors : []),
  ];
  return nested.some((inner) => isOutOfCredits(inner, depth + 1));
}
