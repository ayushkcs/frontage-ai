/**
 * The event protocol between the pipeline and the browser.
 *
 * The run is streamed rather than returned so the interface can show *how* the
 * system reached its result — including the venues and framings it threw away,
 * which is most of the interesting behaviour.
 */
import type {
  CompositeAttempt,
  FramingCandidate,
  FrontageAssessment,
  RejectedVenue,
  Screening,
  Venue,
  VenueResult,
} from '@/domain/types';

export type StageId = 'discover' | 'screen' | 'capture' | 'assess' | 'composite' | 'qc';

export type PipelineEvent =
  | { type: 'run-started'; runId: string; targetVenues: number; at: string }
  | { type: 'stage'; stage: StageId; status: 'active' | 'done'; detail: string }
  | { type: 'discovered'; total: number }
  | { type: 'screened'; venue: Venue; screening: Screening }
  | { type: 'shortlisted'; venues: readonly Venue[] }
  | { type: 'venue-started'; venue: Venue; index: number }
  | { type: 'framing'; placeId: string; candidates: readonly FramingCandidate[]; chosen: number }
  | { type: 'frontage'; placeId: string; image: string; source: string; attribution: string }
  | { type: 'assessed'; placeId: string; assessment: FrontageAssessment }
  | { type: 'product-selected'; placeId: string; productId: string; reason: string }
  | { type: 'attempt'; placeId: string; attempt: CompositeAttempt }
  | { type: 'venue-accepted'; result: VenueResult }
  | { type: 'venue-rejected'; rejection: RejectedVenue }
  | { type: 'log'; level: 'info' | 'warn'; message: string }
  | { type: 'run-finished'; accepted: number; examined: number; durationMs: number }
  | { type: 'out-of-credits' }
  | { type: 'error'; message: string };

export type Emit = (event: PipelineEvent) => void;

/** Serialises an event as a Server-Sent Event frame. */
export function encodeEvent(event: PipelineEvent): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}
