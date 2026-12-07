/**
 * The orchestrator.
 *
 * Reads top to bottom as the system's story: discover a pool, screen it for
 * free, then spend money on the survivors one at a time until enough venues
 * have produced an acceptable visual. Every decision — including every
 * rejection — is emitted as it happens, because the rejections are the part
 * that proves the selection is automated.
 */
import { randomUUID } from 'node:crypto';
import { LIMITS, THRESHOLDS } from '@/config/pipeline';
import { isOutOfCredits } from '@/lib/credits';
import type { RejectedVenue, Venue, VenueResult } from '@/domain/types';
import { discoverVenues } from '@/services/places';
import { dataUrl, toJpeg } from '@/services/imaging';
import { assessFrontage } from '@/services/vision';
import { captureFrontage } from '@/pipeline/stages/capture';
import { renderComposites } from '@/pipeline/stages/render';
import { selectProduct } from '@/pipeline/stages/select-product';
import { nameFrequency, screenVenue } from '@/pipeline/stages/screen';
import type { Emit } from '@/pipeline/events';

export interface RunOptions {
  /** Rotates the London cells sampled, so repeat runs explore new ground. */
  readonly cellOffset?: number;
  readonly targetVenues?: number;
  /**
   * Stop each venue after measurement, before any image is generated.
   *
   * Generation dominates the cost of a run, so calibrating the discovery,
   * framing, qualification and scale thresholds against a full shortlist is
   * affordable only if it can be done without paying for it.
   */
  readonly planOnly?: boolean;
  /** Overrides the default wall-clock budget. Used for long local runs. */
  readonly budgetMs?: number;
  readonly signal?: AbortSignal;
}

export async function runPipeline(emit: Emit, options: RunOptions = {}): Promise<void> {
  const startedAt = Date.now();
  const target = options.targetVenues ?? LIMITS.targetVenues;
  const runId = randomUUID();
  const budgetMs = options.budgetMs ?? LIMITS.runBudgetMs;
  const aborted = () => options.signal?.aborted ?? false;
  const elapsed = () => Date.now() - startedAt;

  emit({ type: 'run-started', runId, targetVenues: target, at: new Date().toISOString() });

  // ── Stage 1: discovery ─────────────────────────────────────────────────────
  emit({ type: 'stage', stage: 'discover', status: 'active', detail: 'Querying Google Places across London' });
  // Rotates the sampled cells minute by minute. An hourly rotation meant every
  // run within the same hour re-derived the identical candidate list, which
  // looks indistinguishable from a hardcoded one. Pass `cellOffset` explicitly
  // to reproduce a specific run.
  const offset = options.cellOffset ?? Math.floor(Date.now() / 60_000);
  const pool = await discoverVenues(offset);
  emit({ type: 'discovered', total: pool.length });
  emit({ type: 'stage', stage: 'discover', status: 'done', detail: `${pool.length} candidates` });

  if (pool.length === 0) {
    emit({ type: 'error', message: 'Google Places returned no candidates for any cell.' });
    return;
  }

  // ── Stage 2: deterministic screening ───────────────────────────────────────
  emit({ type: 'stage', stage: 'screen', status: 'active', detail: 'Applying business-level rules' });
  const frequency = nameFrequency(pool);
  const screened = pool.map((venue) => ({ venue, screening: screenVenue(venue, frequency) }));

  for (const entry of screened) emit({ type: 'screened', ...entry });

  const shortlist = screened
    .filter((entry) => entry.screening.passed)
    .sort((a, b) => b.screening.priority - a.screening.priority)
    .slice(0, LIMITS.maxCandidatesExamined);

  emit({ type: 'shortlisted', venues: shortlist.map((entry) => entry.venue) });
  emit({
    type: 'stage',
    stage: 'screen',
    status: 'done',
    detail: `${shortlist.length} of ${pool.length} passed`,
  });

  // ── Stages 3–6: per venue, until the target is met ─────────────────────────
  let accepted = 0;
  let examined = 0;

  for (const [index, entry] of shortlist.entries()) {
    if (accepted >= target || aborted()) break;

    if (elapsed() + LIMITS.venueBudgetMs > budgetMs) {
      emit({
        type: 'log',
        level: 'warn',
        message:
          `Stopping with ${shortlist.length - index} candidates unexamined: the remaining ` +
          `wall-clock budget cannot hold another venue. Raise budgetMs for a longer run.`,
      });
      break;
    }

    examined++;

    const reject = (stage: string, reason: string, evidence?: string) =>
      emit({ type: 'venue-rejected', rejection: summarise(entry.venue, stage, reason, evidence) });

    emit({ type: 'venue-started', venue: entry.venue, index });

    try {
      const result = await processVenue(entry.venue, entry.screening, emit, reject, options);
      if (result) {
        accepted++;
        emit({ type: 'venue-accepted', result });
      }
    } catch (error) {
      // Every later venue would fail the same way: end the run and say why.
      if (isOutOfCredits(error)) {
        emit({ type: 'out-of-credits' });
        break;
      }
      reject('pipeline', error instanceof Error ? error.message : 'Unexpected failure');
    }
  }

  emit({
    type: 'run-finished',
    accepted,
    examined,
    durationMs: Date.now() - startedAt,
  });
}

type Reject = (stage: string, reason: string, evidence?: string) => void;

async function processVenue(
  venue: Venue,
  screening: VenueResult['screening'],
  emit: Emit,
  reject: Reject,
  options: RunOptions,
): Promise<VenueResult | null> {
  // Stage 3 — frontage capture.
  emit({ type: 'stage', stage: 'capture', status: 'active', detail: venue.name });
  const capture = await captureFrontage(venue);

  if (capture.candidates.length > 0) {
    const chosen = capture.ok
      ? capture.candidates.reduce((best, c, i, all) => (c.score > all[best]!.score ? i : best), 0)
      : -1;
    emit({ type: 'framing', placeId: venue.placeId, candidates: capture.candidates, chosen });
  }

  if (!capture.ok) {
    reject('capture', capture.reason);
    return null;
  }

  const { image } = capture;
  const size = { width: image.width, height: image.height };
  const frontagePreview = dataUrl(await toJpeg(image.bytes, 1280, 88));
  emit({
    type: 'frontage',
    placeId: venue.placeId,
    image: frontagePreview,
    source: image.source,
    attribution: image.provenance.attribution,
  });
  emit({ type: 'stage', stage: 'capture', status: 'done', detail: `via ${image.source}` });

  // Stage 4 — is this frontage worth pitching at all?
  emit({ type: 'stage', stage: 'assess', status: 'active', detail: venue.name });
  const assessment = await assessFrontage(venue, image.bytes);
  emit({ type: 'assessed', placeId: venue.placeId, assessment });

  if (assessment.decision === 'reject' || assessment.suitability < THRESHOLDS.suitability) {
    reject('assess', assessment.reason, frontagePreview);
    return null;
  }
  emit({
    type: 'stage',
    stage: 'assess',
    status: 'done',
    detail: `suitability ${assessment.suitability.toFixed(2)}`,
  });

  // Stage 5 — choose which product to pitch, then generate and verify.
  const choice = await selectProduct(venue, image.bytes);
  emit({
    type: 'product-selected',
    placeId: venue.placeId,
    productId: choice.product.id,
    reason: choice.reason,
  });

  if (options.planOnly) {
    reject('plan-only', `Would pitch the ${choice.product.name} — generation skipped`, frontagePreview);
    return null;
  }

  emit({ type: 'stage', stage: 'composite', status: 'active', detail: choice.product.name });
  const render = await renderComposites({
    venue,
    frontage: image.bytes,
    size,
    product: choice.product,
    onAttempt: (attempt) => emit({ type: 'attempt', placeId: venue.placeId, attempt }),
  });
  const tries = render.attempts.length;
  emit({
    type: 'stage',
    stage: 'composite',
    status: 'done',
    detail: `${choice.product.name} · ${tries} attempt${tries === 1 ? '' : 's'}`,
  });

  if (!render.accepted?.image || !render.accepted.change || !render.accepted.quality) {
    // Illustrate the rejection with the strongest attempt, not the most recent.
    const best = render.best;
    emit({ type: 'stage', stage: 'qc', status: 'done', detail: `rejected ${venue.name}` });
    reject('qc', best?.failureReason ?? 'No acceptable composite produced', best?.image ?? undefined);
    return null;
  }
  emit({ type: 'stage', stage: 'qc', status: 'done', detail: `accepted ${venue.name}` });

  return {
    venue,
    screening,
    frontage: {
      image: frontagePreview,
      source: image.source,
      provenance: image.provenance,
      candidates: capture.candidates,
      assessment,
    },
    product: { id: choice.product.id, reason: choice.reason },
    attempts: render.attempts,
    final: {
      image: render.accepted.image,
      productId: render.accepted.productId,
      change: render.accepted.change,
      quality: render.accepted.quality,
    },
  };
}

function summarise(venue: Venue, stage: string, reason: string, evidence?: string): RejectedVenue {
  return {
    venue: {
      placeId: venue.placeId,
      name: venue.name,
      address: venue.address,
      postcode: venue.postcode,
    },
    stage,
    reason,
    evidence,
  };
}
