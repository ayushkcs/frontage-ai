'use client';

/** One delivered venue: the before/after, the product used, and the audit trail. */
import { useState } from 'react';
import clsx from 'clsx';
import { productById } from '@/config/catalogue';
import { BeforeAfter } from '@/components/BeforeAfter';
import { DownloadMenu } from '@/components/DownloadMenu';
import { Evidence } from '@/components/Evidence';
import { PlanterSwap, type SwapPhase } from '@/components/PlanterSwap';
import { CloseButton } from '@/components/ui/Modal';
import { Card, Eyebrow, Tag } from '@/components/ui/primitives';
import type { ActiveVenue } from '@/hooks/useRun';
import type { Product, VenueResult as Result } from '@/domain/types';

const SOURCE_LABEL: Record<string, string> = {
  'street-view': 'Street View',
  'place-photo': 'Google photo',
  website: 'Venue website',
};

export function VenueResult({
  result,
  onChange,
  onOutOfCredits,
  onClose,
}: {
  result: Result;
  /** Receives the result with a swapped planter. Without it the planter is read-only. */
  onChange?: (next: Result) => void;
  onOutOfCredits?: () => void;
  /** Renders a close button, for when the card is shown in a dialog. */
  onClose?: () => void;
}) {
  const product = productById(result.final.productId);
  const { address, postcode } = result.venue;
  const fullAddress = postcode && !address.includes(postcode) ? `${address} · ${postcode}` : address;

  const [pendingId, setPendingId] = useState<string | null>(null);
  const [phase, setPhase] = useState<SwapPhase>({ kind: 'idle' });

  const pick = (productId: string) => {
    setPendingId(productId === result.final.productId ? null : productId);
    if (phase.kind === 'failed') setPhase({ kind: 'idle' });
  };

  const generate = async () => {
    if (!pendingId || !onChange) return;
    const productId = pendingId;
    setPendingId(null);
    setPhase({ kind: 'busy', productId });

    try {
      const response = await fetch('/api/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venue: {
            placeId: result.venue.placeId,
            name: result.venue.name,
            address: result.venue.address,
            postcode: result.venue.postcode,
            primaryType: result.venue.primaryType,
          },
          frontage: result.frontage.image,
          productId,
        }),
      });

      if (response.status === 402) {
        onOutOfCredits?.();
        setPhase({ kind: 'failed', message: 'Out of credits for image generation.' });
        return;
      }

      const body = await response.json().catch(() => null);
      if (!response.ok || !body) {
        setPhase({ kind: 'failed', message: body?.error ?? 'Generation failed. Try again.' });
        return;
      }

      if (body.ok) {
        onChange({ ...result, product: body.product, attempts: body.attempts, final: body.final });
        setPhase({ kind: 'idle' });
      } else {
        // Rejected by QC: keep the current mockup and say why in a few words.
        setPhase({
          kind: 'failed',
          message: `Rejected: ${(body.summary ?? 'did not pass the quality check').replace(/\.$/, '')}. Current version kept.`,
        });
      }
    } catch {
      setPhase({ kind: 'failed', message: 'Connection lost. Try again.' });
    }
  };

  return (
    <Card className="rise overflow-hidden">
      <header
        className={clsx(
          'relative flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-5',
          onClose && 'pr-16',
        )}
      >
        <div className="min-w-0">
          <h3 className="text-[18px] font-semibold tracking-tight text-fg">{result.venue.name}</h3>
          <p className="mt-0.5 text-[13px] text-fg-3">{fullAddress}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag>{SOURCE_LABEL[result.frontage.source] ?? result.frontage.source}</Tag>
          <Tag tone="accept">QC {result.final.quality.overall.toFixed(2)}</Tag>
          <span className="mx-1.5 h-5 w-px bg-line" aria-hidden />
          <DownloadMenu
            before={result.frontage.image}
            after={result.final.image}
            venueName={result.venue.name}
            venueAddress={fullAddress}
          />
          {onClose && (
            <CloseButton
              onClick={onClose}
              className="absolute top-4 right-4 sm:top-1/2 sm:-translate-y-1/2"
            />
          )}
        </div>
      </header>

      <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="p-4 sm:p-6">
          <div className="relative">
            <BeforeAfter
              before={result.frontage.image}
              after={result.final.image}
              alt={result.venue.name}
            />
            {phase.kind === 'busy' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-white/70 backdrop-blur-[3px]">
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-brand/20 border-t-brand" />
                <div className="text-center">
                  <p className="text-[14px] font-medium text-fg">
                    Placing {productById(phase.productId).name}
                  </p>
                  <p className="mt-0.5 text-[12px] text-fg-3">This can take a minute or two</p>
                </div>
              </div>
            )}
          </div>
        </div>

        <aside className="space-y-6 border-t border-line p-6 lg:border-t-0 lg:border-l">
          {onChange ? (
            <PlanterSwap
              currentId={result.final.productId}
              reason={result.product.reason}
              pendingId={pendingId}
              phase={phase}
              onPick={pick}
              onGenerate={generate}
              onCancel={() => setPendingId(null)}
            />
          ) : (
            <ProductUsed product={product} reason={result.product.reason} />
          )}
          <Evidence
            candidates={result.frontage.candidates}
            assessment={result.frontage.assessment}
            attempts={result.attempts}
            provenance={result.frontage.provenance}
          />
        </aside>
      </div>
    </Card>
  );
}

function ProductUsed({ product, reason }: { product: Product; reason?: string }) {
  return (
    <div className="flex gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={product.photo}
        alt={product.name}
        className="h-16 w-14 shrink-0 rounded-lg object-cover object-bottom"
      />
      <div className="min-w-0">
        <Eyebrow>Planter</Eyebrow>
        <p className="mt-0.5 text-[14px] font-medium text-fg">{product.name}</p>
        {reason && <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-fg-3">{reason}</p>}
      </div>
    </div>
  );
}

/** The venue currently being worked on, filling in as events arrive. */
export function ActiveVenuePanel({ active }: { active: ActiveVenue }) {
  const product = active.product ? productById(active.product.id) : null;
  const image =
    active.attempts.find((a) => a.accepted)?.image ?? active.attempts.at(-1)?.image ?? active.frontage;

  return (
    <Card className="rise overflow-hidden">
      <header className="flex items-center gap-3 border-b border-line px-6 py-4">
        <span className="pulse-dot h-2 w-2 shrink-0 rounded-full bg-brand" />
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold text-fg">{active.venue.name}</h3>
          <p className="truncate text-[13px] text-fg-3">{active.venue.address}</p>
        </div>
      </header>

      <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="p-4 sm:p-6">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt={active.venue.name} className="w-full rounded-xl" />
          ) : (
            <div className="flex aspect-square w-full items-center justify-center rounded-xl bg-sunken text-[13px] text-fg-3">
              Capturing frontage…
            </div>
          )}
        </div>
        <aside className="space-y-6 border-t border-line p-6 lg:border-t-0 lg:border-l">
          {product && <ProductUsed product={product} reason={active.product?.reason} />}
          <Evidence
            candidates={active.candidates}
            assessment={active.assessment}
            attempts={active.attempts}
            provenance={null}
          />
        </aside>
      </div>
    </Card>
  );
}
