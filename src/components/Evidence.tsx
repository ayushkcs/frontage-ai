'use client';

/**
 * The audit trail for one venue: the QC checks, the framings considered, and
 * where the photo came from. The rejected alternatives are what show the
 * selection ran unsupervised.
 */
import { useState } from 'react';
import clsx from 'clsx';
import { Field, Score, Segmented, Tag } from '@/components/ui/primitives';
import type {
  CompositeAttempt,
  FramingCandidate,
  FrontageAssessment,
  Provenance,
} from '@/domain/types';

type TabId = 'checks' | 'framing' | 'source';

const TABS: ReadonlyArray<{ value: TabId; label: string }> = [
  { value: 'checks', label: 'Checks' },
  { value: 'framing', label: 'Framing' },
  { value: 'source', label: 'Source' },
];

export function Evidence({
  candidates,
  assessment,
  attempts,
  provenance,
}: {
  candidates: readonly FramingCandidate[];
  assessment: FrontageAssessment | null;
  attempts: readonly CompositeAttempt[];
  provenance: Provenance | null;
}) {
  const [tab, setTab] = useState<TabId>('checks');
  const tabs = provenance ? TABS : TABS.filter((item) => item.value !== 'source');

  return (
    <div>
      <Segmented options={tabs} value={tab} onChange={setTab} size="sm" />
      <div className="mt-5">
        {tab === 'checks' && <ChecksTab attempts={attempts} />}
        {tab === 'framing' && <FramingTab candidates={candidates} assessment={assessment} />}
        {tab === 'source' && provenance && <SourceTab provenance={provenance} />}
      </div>
    </div>
  );
}

function ChecksTab({ attempts }: { attempts: readonly CompositeAttempt[] }) {
  if (attempts.length === 0) {
    return <p className="text-[13px] text-fg-3">Waiting for the first render.</p>;
  }

  return (
    <div className="space-y-6">
      {attempts.map((attempt) => (
        <div key={attempt.attempt} className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-medium text-fg">Attempt {attempt.attempt}</span>
            <Tag tone={attempt.accepted ? 'accept' : 'reject'}>
              {attempt.accepted ? 'Passed' : 'Rejected'}
            </Tag>
            <span className="tnum ml-auto text-[12px] text-fg-3">
              {(attempt.durationMs / 1000).toFixed(1)}s
            </span>
          </div>

          {attempt.quality && (
            <div className="space-y-2">
              <Score label="Product match" value={attempt.quality.productFidelity} floor={0.5} />
              <Score label="Placement" value={attempt.quality.placement} floor={0.5} />
              <Score label="Scale" value={attempt.quality.scalePlausibility} floor={0.5} />
              <Score label="Grounding" value={attempt.quality.grounding} floor={0.5} />
              <Score label="Lighting" value={attempt.quality.lightingConsistency} floor={0.5} />
              <Score label="Scene intact" value={attempt.quality.sceneIntegrity} floor={0.5} />
            </div>
          )}

          {attempt.change && (
            <p className="tnum text-[12px] text-fg-3">
              Pixels changed {(attempt.change.total * 100).toFixed(1)}% · above ground{' '}
              <span className={attempt.change.upper > 0.12 ? 'text-bad' : 'text-ok'}>
                {(attempt.change.upper * 100).toFixed(1)}%
              </span>
            </p>
          )}

          {attempt.failureReason && (
            <p className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] leading-relaxed text-bad">
              {attempt.failureReason}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function FramingTab({
  candidates,
  assessment,
}: {
  candidates: readonly FramingCandidate[];
  assessment: FrontageAssessment | null;
}) {
  const best = candidates.reduce(
    (top, candidate, index, all) => (candidate.score > all[top]!.score ? index : top),
    0,
  );

  return (
    <div className="space-y-5">
      {candidates.length === 0 ? (
        <p className="text-[13px] text-fg-3">Photo came from a fallback source, not Street View.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2.5">
          {candidates.map((candidate, index) => (
            <figure key={`${candidate.camera.heading}-${index}`} title={candidate.verdict}>
              <div
                className={clsx(
                  'overflow-hidden rounded-lg',
                  index === best ? 'ring-2 ring-brand ring-offset-2' : 'opacity-50',
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={candidate.thumbnail} alt="" className="aspect-square w-full object-cover" />
              </div>
              <figcaption className="tnum mt-2 flex justify-between text-[12px]">
                <span className="text-fg-3">{Math.round(candidate.camera.heading)}°</span>
                <span className={candidate.score >= 0.5 ? 'font-medium text-ok' : 'text-fg-3'}>
                  {candidate.score.toFixed(2)}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {assessment && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <Tag tone={assessment.entranceVisible ? 'accept' : 'reject'}>
              Entrance {assessment.entranceVisible ? 'visible' : 'hidden'}
            </Tag>
            <Tag tone={assessment.groundSpaceAvailable ? 'accept' : 'reject'}>
              Pavement {assessment.groundSpaceAvailable ? 'clear' : 'tight'}
            </Tag>
            <Tag tone={assessment.alreadyPlanted ? 'reject' : 'accept'}>
              {assessment.alreadyPlanted ? 'Already planted' : 'Bare frontage'}
            </Tag>
            <Tag tone="measure">Fit {assessment.suitability.toFixed(2)}</Tag>
          </div>
          <p className="text-[13px] leading-relaxed text-fg-2">{assessment.reason}</p>
        </div>
      )}
    </div>
  );
}

function SourceTab({ provenance }: { provenance: Provenance }) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field label="Source">{provenance.source.replace(/-/g, ' ')}</Field>
      <Field label="Retrieved">
        {new Date(provenance.capturedAt).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}
      </Field>
      {provenance.camera && (
        <Field label="Camera">
          {Math.round(provenance.camera.heading)}° · fov {provenance.camera.fov}°
        </Field>
      )}
      {provenance.panoDate && <Field label="Panorama date">{provenance.panoDate}</Field>}
      <div className="col-span-2">
        <Field label="Attribution">{provenance.attribution}</Field>
      </div>
      <div className="col-span-2">
        <Field label="Usage">{provenance.licenceNote}</Field>
      </div>
    </div>
  );
}
