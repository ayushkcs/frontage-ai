/**
 * Re-renders a delivered venue with a different planter. Transport only: the
 * work is in `pipeline/regenerate.ts`.
 *
 * Responds 200 with the outcome (passed or rejected by QC), 402 when the AI
 * Gateway is out of credits, 400 for a malformed request.
 */
import { z } from 'zod';
import { CATALOGUE } from '@/config/catalogue';
import { EnvError, env } from '@/config/env';
import type { Venue } from '@/domain/types';
import { isOutOfCredits } from '@/lib/credits';
import { regenerate } from '@/pipeline/regenerate';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const productIds = CATALOGUE.map((product) => product.id) as [string, ...string[]];

const requestSchema = z.object({
  venue: z.object({
    placeId: z.string().min(1),
    name: z.string().min(1),
    address: z.string(),
    postcode: z.string().nullable().optional(),
    primaryType: z.string().nullable().optional(),
  }),
  // The browser holds the frontage exactly as delivered; Vercel caps a body at 4.5 MB.
  frontage: z.string().max(4_000_000).regex(DATA_URL, 'frontage must be a base64 image data URL'),
  productId: z.enum(productIds),
});

export async function POST(request: Request): Promise<Response> {
  try {
    env();
  } catch (error) {
    const message = error instanceof EnvError ? error.message : 'Configuration error';
    return Response.json({ error: message }, { status: 503 });
  }

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' }, { status: 400 });
  }

  const { venue, frontage, productId } = parsed.data;
  const base64 = DATA_URL.exec(frontage)![2]!;

  const fullVenue: Venue = {
    placeId: venue.placeId,
    name: venue.name,
    address: venue.address,
    postcode: venue.postcode ?? null,
    location: { lat: 0, lng: 0 },
    primaryType: venue.primaryType ?? null,
    types: [],
    website: null,
    rating: null,
    reviewCount: null,
    photoRefs: [],
  };

  try {
    const outcome = await regenerate({
      venue: fullVenue,
      frontage: new Uint8Array(Buffer.from(base64, 'base64')),
      productId,
    });
    return Response.json(outcome);
  } catch (error) {
    if (isOutOfCredits(error)) {
      return Response.json({ error: 'out-of-credits' }, { status: 402 });
    }
    return Response.json(
      { error: error instanceof Error ? error.message : 'Regeneration failed' },
      { status: 500 },
    );
  }
}
