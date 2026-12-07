/**
 * Single source of truth for every secret and external endpoint.
 *
 * Nothing else in the codebase reads `process.env` directly. Access is lazy and
 * validated so that a missing key surfaces as one readable error at the moment
 * a stage actually needs it, rather than as an opaque 401 from a vendor.
 */
import { z } from 'zod';

const schema = z.object({
  /** Google Maps Platform. Needs: Places API (New), Street View Static API. */
  GOOGLE_MAPS_API_KEY: z.string().min(20, 'GOOGLE_MAPS_API_KEY looks malformed'),
  /** Vercel AI Gateway. Fronts both the vision/reasoning models and the image model. */
  AI_GATEWAY_API_KEY: z.string().min(10, 'AI_GATEWAY_API_KEY looks malformed'),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/**
 * Validates and returns the server environment.
 * @throws {EnvError} when a required key is absent or malformed.
 */
export function env(): Env {
  if (cached) return cached;

  const parsed = schema.safeParse({
    GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY,
    AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
  });

  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new EnvError(
      `Missing or invalid environment variables: ${missing}. ` +
        'Copy .env.example to .env.local and fill in the values.',
    );
  }

  cached = parsed.data;
  return cached;
}

/** Reports which keys are present without leaking their values — used by the health endpoint. */
export function envStatus(): Record<keyof Env, boolean> {
  return {
    GOOGLE_MAPS_API_KEY: Boolean(process.env.GOOGLE_MAPS_API_KEY),
    AI_GATEWAY_API_KEY: Boolean(process.env.AI_GATEWAY_API_KEY),
  };
}

export class EnvError extends Error {
  readonly name = 'EnvError';
}
