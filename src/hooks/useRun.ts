'use client';

/**
 * Client-side view of a pipeline run.
 *
 * The run is a stream of decisions, not a request/response, so state is built
 * by folding `PipelineEvent`s as they arrive. Work in progress is kept under
 * `active` so the interface can show a venue being evaluated rather than only
 * the venues that survived.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import type { PipelineEvent, StageId } from '@/pipeline/events';
import type {
  CompositeAttempt,
  FramingCandidate,
  FrontageAssessment,
  RejectedVenue,
  Screening,
  Venue,
  VenueResult,
} from '@/domain/types';

/** The pipeline's six internal stages. The UI groups them into four steps (StageRail). */
const STAGE_IDS: readonly StageId[] = ['discover', 'screen', 'capture', 'assess', 'composite', 'qc'];

export interface StageState {
  readonly status: 'idle' | 'active' | 'done';
  readonly detail: string;
}

export interface ActiveVenue {
  readonly venue: Venue;
  readonly candidates: readonly FramingCandidate[];
  readonly frontage: string | null;
  readonly assessment: FrontageAssessment | null;
  readonly product: { readonly id: string; readonly reason: string } | null;
  readonly attempts: readonly CompositeAttempt[];
}

export interface RunState {
  readonly status: 'idle' | 'running' | 'done' | 'error';
  readonly stages: Readonly<Record<StageId, StageState>>;
  readonly discovered: number;
  readonly screened: ReadonlyArray<{ venue: Venue; screening: Screening }>;
  readonly shortlisted: readonly Venue[];
  readonly active: ActiveVenue | null;
  readonly results: readonly VenueResult[];
  readonly rejections: readonly RejectedVenue[];
  /** Operational notes from the run itself, such as hitting the wall-clock budget. */
  readonly notices: readonly string[];
  readonly summary: { accepted: number; examined: number; durationMs: number } | null;
  readonly error: string | null;
  /** The AI Gateway balance ran out; the run was stopped. */
  readonly outOfCredits: boolean;
}

const idleStages = Object.fromEntries(
  STAGE_IDS.map((id) => [id, { status: 'idle', detail: '' } as StageState]),
) as Record<StageId, StageState>;

const initial: RunState = {
  status: 'idle',
  stages: idleStages,
  discovered: 0,
  screened: [],
  shortlisted: [],
  active: null,
  results: [],
  rejections: [],
  notices: [],
  summary: null,
  error: null,
  outOfCredits: false,
};

function reduce(state: RunState, event: PipelineEvent): RunState {
  switch (event.type) {
    case 'run-started':
      return { ...initial, status: 'running' };

    case 'stage':
      return {
        ...state,
        stages: {
          ...state.stages,
          [event.stage]: { status: event.status, detail: event.detail },
        },
      };

    case 'discovered':
      return { ...state, discovered: event.total };

    case 'screened':
      return { ...state, screened: [...state.screened, { venue: event.venue, screening: event.screening }] };

    case 'shortlisted':
      return { ...state, shortlisted: event.venues };

    case 'venue-started':
      return {
        ...state,
        active: {
          venue: event.venue,
          candidates: [],
          frontage: null,
          assessment: null,
          product: null,
          attempts: [],
        },
      };

    case 'framing':
      return patchActive(state, { candidates: event.candidates });

    case 'frontage':
      return patchActive(state, { frontage: event.image });

    case 'assessed':
      return patchActive(state, { assessment: event.assessment });

    case 'product-selected':
      return patchActive(state, { product: { id: event.productId, reason: event.reason } });

    case 'attempt':
      return patchActive(state, {
        attempts: [...(state.active?.attempts ?? []), event.attempt],
      });

    case 'venue-accepted':
      return { ...state, results: [...state.results, event.result], active: null };

    case 'venue-rejected':
      return { ...state, rejections: [...state.rejections, event.rejection], active: null };

    case 'log':
      return { ...state, notices: [...state.notices, event.message] };

    case 'run-finished':
      return {
        ...state,
        status: 'done',
        active: null,
        summary: { accepted: event.accepted, examined: event.examined, durationMs: event.durationMs },
      };

    case 'out-of-credits':
      return { ...state, outOfCredits: true, active: null };

    case 'error':
      return { ...state, status: 'error', error: event.message, active: null };

    default:
      return state;
  }
}

function patchActive(state: RunState, patch: Partial<ActiveVenue>): RunState {
  if (!state.active) return state;
  return { ...state, active: { ...state.active, ...patch } };
}

export function useRun() {
  const [state, setState] = useState<RunState>(initial);
  const abortRef = useRef<AbortController | null>(null);

  const start = useCallback(async (targetVenues: number) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ ...initial, status: 'running' });

    try {
      const response = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetVenues }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const detail = await response.json().catch(() => ({ error: response.statusText }));
        setState((prev) => ({ ...prev, status: 'error', error: detail.error ?? 'Run failed' }));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith('data: ')) continue;
          const event = JSON.parse(line.slice(6)) as PipelineEvent;
          setState((prev) => reduce(prev, event));
        }
      }

      setState((prev) => (prev.status === 'running' ? { ...prev, status: 'done' } : prev));
    } catch (error) {
      if (controller.signal.aborted) return;
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: error instanceof Error ? error.message : 'Connection lost',
      }));
    }
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setState((prev) => ({ ...prev, status: prev.status === 'running' ? 'done' : prev.status }));
  }, []);

  /** Back to the start screen. Abandons a run in progress; delivered results are already saved. */
  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setState(initial);
  }, []);

  const screeningStats = useMemo(() => {
    const failed = state.screened.filter((entry) => !entry.screening.passed);
    const reasons = new Map<string, number>();
    for (const entry of failed) {
      const blocker = entry.screening.checks.find((check) => check.blocking && !check.passed);
      if (blocker) reasons.set(blocker.label, (reasons.get(blocker.label) ?? 0) + 1);
    }
    return {
      total: state.screened.length,
      passed: state.screened.length - failed.length,
      reasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [state.screened]);

  /** Swaps in a changed version of a delivered result, e.g. after a planter swap. */
  const replaceResult = useCallback((next: VenueResult) => {
    setState((prev) => ({
      ...prev,
      results: prev.results.map((result) =>
        result.venue.placeId === next.venue.placeId ? next : result,
      ),
    }));
  }, []);

  return { state, start, stop, reset, screeningStats, replaceResult };
}
