'use client';

/**
 * The planter on a delivered result, with the option to try another.
 *
 * Choosing a different planter only selects it; generation is a separate,
 * explicit click because it costs credits and takes a minute. The new render
 * goes through the same quality gates as the original — if it fails, the
 * current mockup is kept and the reason shown.
 */
import clsx from 'clsx';
import { CATALOGUE, productById } from '@/config/catalogue';
import { Button, Eyebrow } from '@/components/ui/primitives';

export type SwapPhase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'busy'; readonly productId: string }
  | { readonly kind: 'failed'; readonly message: string };

export function PlanterSwap({
  currentId,
  reason,
  pendingId,
  phase,
  onPick,
  onGenerate,
  onCancel,
}: {
  currentId: string;
  reason: string;
  pendingId: string | null;
  phase: SwapPhase;
  onPick: (productId: string) => void;
  onGenerate: () => void;
  onCancel: () => void;
}) {
  const busy = phase.kind === 'busy';
  const shownId = busy ? phase.productId : (pendingId ?? currentId);
  const shown = productById(shownId);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <Eyebrow>Planter</Eyebrow>
        {!busy && !pendingId && <span className="text-[12px] text-fg-3">Pick another to swap</span>}
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Planter">
        {CATALOGUE.map((product) => {
          const current = product.id === currentId;
          const selected = product.id === shownId;
          return (
            <button
              key={product.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={product.name}
              disabled={busy}
              onClick={() => onPick(product.id)}
              className={clsx(
                'group relative overflow-hidden rounded-lg bg-sunken outline-none transition',
                'focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
                selected ? 'ring-2 ring-brand ring-offset-2' : 'ring-1 ring-line hover:ring-line-strong',
                busy && !selected && 'opacity-40',
                'disabled:cursor-not-allowed',
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={product.photo}
                alt=""
                className={clsx(
                  'aspect-square w-full object-cover object-bottom transition-opacity',
                  !selected && !busy && 'opacity-75 group-hover:opacity-100',
                )}
              />
              {current && (
                <span className="absolute top-1 right-1 rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-fg shadow-card">
                  Current
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className="mt-3 text-[14px] font-medium text-fg">{shown.name}</p>

      {busy ? (
        <p className="mt-0.5 text-[12px] text-fg-3">Generating and checking…</p>
      ) : pendingId ? (
        <div className="mt-2.5 flex items-center gap-2">
          <Button size="sm" onClick={onGenerate}>
            Generate with {shown.name}
          </Button>
          <Button size="sm" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      ) : (
        <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-fg-3">{reason}</p>
      )}

      {phase.kind === 'failed' && (
        <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-[12px] leading-relaxed text-bad">
          {phase.message}
        </p>
      )}
    </div>
  );
}
