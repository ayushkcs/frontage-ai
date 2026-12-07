'use client';

/**
 * The four steps of the product, as a user thinks of them. The pipeline runs
 * six internal stages; they are grouped here so the rail reads as the product
 * rather than the implementation. Vision qualification needs the captured
 * frontage, so "Pick good fits" covers capture and assessment together.
 */
import clsx from 'clsx';
import type { StageId } from '@/pipeline/events';
import type { RunState, StageState } from '@/hooks/useRun';

const STEPS: ReadonlyArray<{ name: string; hint: string; stages: readonly StageId[] }> = [
  { name: 'Find venues', hint: 'Independent London venues', stages: ['discover', 'screen'] },
  { name: 'Pick good fits', hint: 'Vision check on the frontage', stages: ['capture', 'assess'] },
  { name: 'Place planters', hint: 'Real products, to scale', stages: ['composite'] },
  { name: 'Quality check', hint: 'Rejects anything off', stages: ['qc'] },
];

function combine(stages: StageState[], finished: boolean): StageState {
  // Once the run has ended nothing is in progress, whatever the last event said.
  if (finished) {
    const touched = stages.filter((stage) => stage.status !== 'idle');
    return touched.length > 0
      ? { status: 'done', detail: touched.at(-1)!.detail }
      : { status: 'idle', detail: '' };
  }
  const active = stages.find((stage) => stage.status === 'active');
  if (active) return active;
  if (stages.every((stage) => stage.status === 'done')) {
    return { status: 'done', detail: stages.at(-1)?.detail ?? '' };
  }
  const started = stages.filter((stage) => stage.status === 'done');
  if (started.length > 0) {
    return { status: 'active', detail: started.at(-1)!.detail };
  }
  return { status: 'idle', detail: '' };
}

export function StageRail({ state }: { state: RunState }) {
  const idle = state.status === 'idle';

  return (
    <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-card lg:grid-cols-4">
      {STEPS.map((step, index) => {
        const current = combine(
          step.stages.map((id) => state.stages[id]),
          state.status === 'done' || state.status === 'error',
        );
        return (
          <li key={step.name} className="flex min-h-[88px] gap-3 bg-surface px-5 py-4">
            <StepMarker index={index} status={current.status} />
            <div className="min-w-0">
              <p
                className={clsx(
                  'text-[14px] font-medium',
                  current.status === 'idle' && !idle ? 'text-fg-3' : 'text-fg',
                )}
              >
                {step.name}
              </p>
              <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-fg-3">
                {idle || !current.detail ? step.hint : current.detail}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function StepMarker({ index, status }: { index: number; status: StageState['status'] }) {
  if (status === 'done') {
    return (
      <span className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-white">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
          <path d="M2.5 6.2 5 8.5l4.5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  return (
    <span
      className={clsx(
        'tnum mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-medium',
        status === 'active'
          ? 'bg-brand-soft text-brand ring-1 ring-brand/30'
          : 'bg-sunken text-fg-3',
      )}
    >
      {status === 'active' ? <span className="pulse-dot h-2 w-2 rounded-full bg-brand" /> : index + 1}
    </span>
  );
}
