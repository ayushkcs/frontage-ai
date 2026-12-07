/**
 * Generate the composite, then decide whether it may be sent.
 *
 * Verification has two independent layers because they fail differently.
 *
 * The scene-change measurement is arithmetic. It compares the output with the
 * original at low frequency and knows how much of the frame moved and where —
 * which catches a regenerated photograph or a rewritten fascia without an
 * opinion being involved. It never alters the image: an earlier version of
 * this system reverted out-of-bounds pixels and the seam it left was the most
 * visible defect in the output. A bad generation is rejected, not repaired.
 *
 * The vision judge is perceptual. It catches what is numerically fine but
 * obviously wrong: a planter dressing the shopfront next door, a product the
 * model reinterpreted, a shadow pointing the wrong way. Neither layer can
 * substitute for the other.
 */
import { isOutOfCredits, OutOfCreditsError } from '@/lib/credits';
import { LIMITS, THRESHOLDS } from '@/config/pipeline';
import type { CompositeAttempt, Product, QualityVerdict, SceneChange, Venue } from '@/domain/types';
import { composite } from '@/services/compositor';
import { dataUrl, toJpeg, type Dimensions } from '@/services/imaging';
import { loadProductImage } from '@/services/product-assets';
import { auditPlacement, judgeComposite } from '@/services/vision';

export interface RenderOutcome {
  readonly attempts: readonly CompositeAttempt[];
  readonly accepted: CompositeAttempt | null;
  /**
   * The strongest attempt, accepted or not.
   *
   * A retry is not reliably an improvement — the second generation is a fresh
   * roll, and it can land worse than the one it was meant to fix. Reporting
   * the last attempt would therefore show the weaker image whenever that
   * happens, so selection is by score rather than by recency. When an attempt
   * passes the gate the loop stops there and the best is that attempt; when
   * none passes, this is the image the rejection is illustrated with.
   */
  readonly best: CompositeAttempt | null;
}

/** Generates, verifies, and retries once with the failure fed back in. */
export async function renderComposites(args: {
  venue: Venue;
  frontage: Uint8Array;
  size: Dimensions;
  product: Product;
  onAttempt: (attempt: CompositeAttempt) => void;
  /**
   * Adds a narrow physical-placement audit after the QC gates pass. Used for
   * manual swaps: one more vision call per passing attempt, for a stricter bar.
   */
  strict?: boolean;
}): Promise<RenderOutcome> {
  const productReference = await loadProductImage(args.product);
  const attempts: CompositeAttempt[] = [];
  let priorFailure: string | undefined;

  for (let attempt = 1; attempt <= LIMITS.maxCompositeAttempts; attempt++) {
    const record = await runOnce({ ...args, productReference, attempt, priorFailure });
    attempts.push(record);
    args.onAttempt(record);

    // Stop as soon as one passes: a further generation costs money and cannot
    // improve on an image that already clears every gate.
    if (record.accepted) return { attempts, accepted: record, best: record };
    priorFailure = record.failureReason ?? undefined;
  }

  return { attempts, accepted: null, best: strongest(attempts) };
}

/** Highest overall quality, with a rendered image. Null when nothing rendered. */
function strongest(attempts: readonly CompositeAttempt[]): CompositeAttempt | null {
  const rendered = attempts.filter((attempt) => attempt.image !== null);
  if (rendered.length === 0) return null;

  return rendered.reduce((best, attempt) =>
    (attempt.quality?.overall ?? 0) > (best.quality?.overall ?? 0) ? attempt : best,
  );
}

async function runOnce(args: {
  attempt: number;
  venue: Venue;
  frontage: Uint8Array;
  size: Dimensions;
  product: Product;
  productReference: Uint8Array;
  priorFailure: string | undefined;
  strict?: boolean;
}): Promise<CompositeAttempt> {
  const startedAt = Date.now();
  const base = { attempt: args.attempt, productId: args.product.id };

  try {
    const result = await composite({
      frontage: args.frontage,
      productReference: args.productReference,
      product: args.product,
      venueName: args.venue.name,
      size: args.size,
      priorFailure: args.priorFailure,
    });

    const quality = await judgeComposite({
      original: args.frontage,
      productReference: args.productReference,
      composite: result.image,
      product: args.product,
      venue: args.venue,
    });

    let failure = firstFailure(result.change, quality);

    if (!failure && args.strict) {
      const audit = await auditPlacement({ original: args.frontage, composite: result.image });
      if (!audit.pass || audit.problems.length > 0) {
        failure = {
          reason: `Placement audit: ${audit.problems.join('; ') || audit.summary}`,
          summary: brief(audit.summary) || 'Planters are not placed believably',
        };
      }
    }

    return {
      ...base,
      image: dataUrl(await toJpeg(result.image, 1280, 90)),
      change: result.change,
      quality,
      accepted: failure === null,
      failureReason: failure?.reason ?? null,
      failureSummary: failure?.summary,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    // Not a bad generation: there is nothing to generate with. Stop the run.
    if (isOutOfCredits(error)) throw new OutOfCreditsError(error);
    return {
      ...base,
      image: null,
      change: null,
      quality: null,
      accepted: false,
      failureReason: error instanceof Error ? error.message : 'Generation failed',
      failureSummary: 'Generation failed',
      durationMs: Date.now() - startedAt,
    };
  }
}

/** A model-written summary, held to a few words and no trailing full stop. */
function brief(text: string, maxWords = 8): string {
  const words = text.trim().replace(/[.!]+$/, '').split(/\s+/).filter(Boolean);
  const cut = words.slice(0, maxWords).join(' ');
  return cut.charAt(0).toUpperCase() + cut.slice(1);
}

/** Why an attempt was rejected: the full reason, and a few words for the UI. */
interface Failure {
  readonly reason: string;
  readonly summary: string;
}

/** Plain words for the dimension that failed, as shown to the user. */
const DIMENSION_SUMMARY: Record<string, string> = {
  'product fidelity': "Planter doesn't match the product",
  placement: 'Planter is in the wrong spot',
  'scale plausibility': 'Planter is the wrong size',
  grounding: "Planter isn't standing on the ground",
  'lighting consistency': "Lighting doesn't match the photo",
  'scene integrity': 'The photo was altered',
};

/**
 * The accept bar, in one place and in priority order.
 * Returns the reason for rejection, or null when the image passes.
 */
function firstFailure(change: SceneChange, quality: QualityVerdict): Failure | null {
  const bounds = THRESHOLDS.sceneChange;

  if (change.lower < bounds.minLower) {
    return {
      reason: 'No product rendered: the ground is unchanged from the original photograph',
      summary: 'No planter was placed',
    };
  }
  if (change.total > bounds.maxTotal) {
    return {
      reason: `Regenerated rather than edited: ${(change.total * 100).toFixed(0)}% of the frame differs from the original`,
      summary: 'The photo was altered',
    };
  }
  if (change.upper > bounds.maxUpper) {
    return {
      reason: `Building altered: ${(change.upper * 100).toFixed(0)}% of the frame above the ground plane differs from the original`,
      summary: 'The building was altered',
    };
  }

  const dimensions: ReadonlyArray<readonly [string, number]> = [
    ['product fidelity', quality.productFidelity],
    ['placement', quality.placement],
    ['scale plausibility', quality.scalePlausibility],
    ['grounding', quality.grounding],
    ['lighting consistency', quality.lightingConsistency],
    ['scene integrity', quality.sceneIntegrity],
  ];
  // The weakest dimension names a blocking defect in plain words.
  const weakest = dimensions.reduce((low, entry) => (entry[1] < low[1] ? entry : low));
  const weakestSummary = DIMENSION_SUMMARY[weakest[0]]!;

  if (quality.blockingDefects.length > 0) {
    return {
      reason: `Blocking defect: ${quality.blockingDefects.join('; ')}`,
      summary: weakestSummary,
    };
  }

  for (const [label, score] of dimensions) {
    if (score < THRESHOLDS.qualityFloor) {
      return {
        reason: `${label} scored ${score.toFixed(2)}, below the ${THRESHOLDS.qualityFloor} floor`,
        summary: DIMENSION_SUMMARY[label]!,
      };
    }
  }

  if (quality.decision === 'reject') {
    return { reason: `Quality judge rejected: ${quality.reason}`, summary: weakestSummary };
  }
  if (quality.overall < THRESHOLDS.quality) {
    return {
      reason: `Overall quality ${quality.overall.toFixed(2)} below the ${THRESHOLDS.quality} bar`,
      summary: 'Not realistic enough',
    };
  }
  return null;
}
