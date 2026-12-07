'use client';

/**
 * What the pipeline threw away, and why. Collapsed by default behind a count:
 * the evidence stays one click away without pushing the results down.
 * Operational notices sit outside the fold, because they explain the run.
 * A thumbnail opens the full image with the whole reason beside it.
 */
import { useId, useState } from 'react';
import clsx from 'clsx';
import { CloseButton, Modal } from '@/components/ui/Modal';
import { Card, Eyebrow, Tag } from '@/components/ui/primitives';
import type { RejectedVenue } from '@/domain/types';

const STAGE_LABEL: Record<string, string> = {
  capture: 'No usable photo',
  assess: 'Not a good fit',
  'plan-only': 'Not generated',
  qc: 'Failed QC',
  pipeline: 'Error',
};

export function RunLedger({
  rejections,
  screening,
  notices,
}: {
  rejections: readonly RejectedVenue[];
  screening: { total: number; passed: number; reasons: ReadonlyArray<[string, number]> };
  notices: readonly string[];
}) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<RejectedVenue | null>(null);
  const panelId = useId();

  const screenedOut = screening.total - screening.passed;
  const hasDetail = screening.reasons.length > 0 || rejections.length > 0;
  if (!hasDetail && notices.length === 0) return null;

  const summary = [
    screenedOut > 0 && `${screenedOut} screened out`,
    rejections.length > 0 && `${rejections.length} after review`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="space-y-4">
      {notices.length > 0 && (
        <ul className="space-y-2">
          {notices.map((notice, index) => (
            <li key={index} className="rounded-lg bg-warn-soft px-4 py-2.5 text-[13px] text-warn">
              {notice}
            </li>
          ))}
        </ul>
      )}

      {hasDetail && (
        <Card className="divide-y divide-line overflow-hidden">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
            className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left transition-colors outline-none hover:bg-sunken/60 focus-visible:bg-sunken"
          >
            <span className="flex min-w-0 items-baseline gap-3">
              <span className="text-[16px] font-semibold tracking-tight text-fg">Rejected</span>
              <span className="truncate text-[13px] text-fg-3">{summary}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-fg-2">
              {open ? 'Hide' : 'Show'}
              <svg
                width="10"
                height="10"
                viewBox="0 0 10 10"
                fill="none"
                aria-hidden
                className={clsx('transition-transform duration-200', open && 'rotate-180')}
              >
                <path
                  d="m2.5 4 2.5 2.5L7.5 4"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>

          {open && (
            <div id={panelId} className="divide-y divide-line">
              {screening.reasons.length > 0 && (
                <div className="px-6 py-5">
                  <Eyebrow>Screened out · {screenedOut}</Eyebrow>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {screening.reasons.map(([reason, count]) => (
                      <span
                        key={reason}
                        className="inline-flex h-7 items-center gap-2 rounded-full border border-line px-3 text-[13px] text-fg-2"
                      >
                        {reason}
                        <span className="tnum font-medium text-fg">{count}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {rejections.map((rejection, index) => (
                <div key={`${rejection.venue.placeId}-${index}`} className="flex gap-4 px-6 py-4">
                  {rejection.evidence ? (
                    <button
                      type="button"
                      aria-label={`Preview ${rejection.venue.name}`}
                      onClick={() => setPreview(rejection)}
                      className="group relative h-16 w-24 shrink-0 overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={rejection.evidence}
                        alt=""
                        className="h-full w-full cursor-zoom-in object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/25 group-hover:opacity-100">
                        <ZoomIcon />
                      </span>
                    </button>
                  ) : (
                    <div className="h-16 w-24 shrink-0 rounded-lg bg-sunken" />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-medium text-fg">{rejection.venue.name}</span>
                      {rejection.venue.postcode && (
                        <span className="text-[13px] text-fg-3">{rejection.venue.postcode}</span>
                      )}
                      <Tag tone="reject">{STAGE_LABEL[rejection.stage] ?? rejection.stage}</Tag>
                    </div>
                    <p className="line-clamp-2 text-[13px] leading-relaxed text-fg-2">
                      {rejection.reason}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {preview?.evidence && (
        <Modal
          onClose={() => setPreview(null)}
          label={preview.venue.name}
          className="w-[min(960px,calc(100%-2rem))]"
        >
          <div className="overflow-hidden rounded-2xl bg-surface">
            <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[16px] font-semibold tracking-tight text-fg">
                    {preview.venue.name}
                  </h3>
                  <Tag tone="reject">{STAGE_LABEL[preview.stage] ?? preview.stage}</Tag>
                </div>
                <p className="mt-0.5 text-[13px] text-fg-3">
                  {preview.venue.postcode && !preview.venue.address.includes(preview.venue.postcode)
                    ? `${preview.venue.address} · ${preview.venue.postcode}`
                    : preview.venue.address}
                </p>
              </div>
              <CloseButton onClick={() => setPreview(null)} className="-mr-2 shrink-0" />
            </header>
            <div className="p-4 sm:p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview.evidence}
                alt={preview.venue.name}
                className="max-h-[70dvh] w-full rounded-xl bg-sunken object-contain"
              />
              <p className="mt-4 text-[13px] leading-relaxed text-fg-2">{preview.reason}</p>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

function ZoomIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden className="text-white">
      <circle cx="8" cy="8" r="5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 5.75v4.5M5.75 8h4.5M11.75 11.75 15 15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
