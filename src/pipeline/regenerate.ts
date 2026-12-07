/**
 * Re-renders one delivered venue with a planter the user picked.
 *
 * Everything up to the product choice has already been decided by the
 * pipeline — the venue, the framing, the qualification — so this reuses the
 * captured frontage as it was delivered and runs only the last two stages: the
 * same generation brief and the same verification gates, with the same retry.
 * A user's choice of product does not lower the bar, it raises it: on top of
 * the usual gates each passing attempt gets a narrow placement audit (does
 * every planter physically stand on the pavement?). If no attempt passes, the
 * previous mockup stands and a short reason is returned.
 */
import { productById } from '@/config/catalogue';
import type { CompositeAttempt, Venue, VenueResult } from '@/domain/types';
import { renderComposites } from '@/pipeline/stages/render';
import { dimensions } from '@/services/imaging';

export type RegenerateOutcome =
  | {
      readonly ok: true;
      readonly product: VenueResult['product'];
      readonly attempts: readonly CompositeAttempt[];
      readonly final: VenueResult['final'];
    }
  | {
      readonly ok: false;
      readonly attempts: readonly CompositeAttempt[];
      readonly reason: string;
      /** A few plain words for the UI. */
      readonly summary: string;
    };

export async function regenerate(args: {
  venue: Venue;
  frontage: Uint8Array;
  productId: string;
}): Promise<RegenerateOutcome> {
  const product = productById(args.productId);
  const size = await dimensions(args.frontage);

  const render = await renderComposites({
    venue: args.venue,
    frontage: args.frontage,
    size,
    product,
    onAttempt: () => {},
    strict: true,
  });

  const accepted = render.accepted;
  if (!accepted?.image || !accepted.change || !accepted.quality) {
    return {
      ok: false,
      attempts: render.attempts,
      reason: render.best?.failureReason ?? 'No attempt passed the quality check',
      summary: render.best?.failureSummary ?? 'Did not pass the quality check',
    };
  }

  return {
    ok: true,
    product: { id: product.id, reason: 'Chosen manually' },
    attempts: render.attempts,
    final: {
      image: accepted.image,
      productId: accepted.productId,
      change: accepted.change,
      quality: accepted.quality,
    },
  };
}
