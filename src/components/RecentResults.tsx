'use client';

/**
 * The last few delivered results, saved in this browser. Each card opens the
 * full result — slider, checks, download and planter swap — in a dialog.
 */
import { useState } from 'react';
import { productById } from '@/config/catalogue';
import { VenueResult } from '@/components/VenueResult';
import { Modal } from '@/components/ui/Modal';
import type { VenueResult as Result } from '@/domain/types';
import type { SavedResult } from '@/lib/history';

const relative = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });

function ago(timestamp: number): string {
  const minutes = Math.round((timestamp - Date.now()) / 60_000);
  if (Math.abs(minutes) < 1) return 'just now';
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour');
  return relative.format(Math.round(hours / 24), 'day');
}

export function RecentResults({
  items,
  onChange,
  onOutOfCredits,
}: {
  items: readonly SavedResult[];
  onChange: (next: Result) => void;
  onOutOfCredits: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = items.find((entry) => entry.result.venue.placeId === openId)?.result ?? null;

  if (items.length === 0) return null;

  return (
    <section className="space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[16px] font-semibold tracking-tight">Recent results</h2>
        <span className="text-[13px] text-fg-3">Saved in this browser</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {items.map(({ result, savedAt }) => (
          <button
            key={result.venue.placeId}
            type="button"
            onClick={() => setOpenId(result.venue.placeId)}
            className="group overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-card transition-shadow outline-none hover:shadow-[0_8px_24px_-12px_rgb(20_20_19/0.2)] focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          >
            <div className="relative aspect-[4/3] overflow-hidden bg-sunken">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={result.final.image}
                alt={`${result.venue.name} with planters`}
                className="h-full w-full object-cover object-[50%_75%] transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <span className="absolute top-2.5 left-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
                {productById(result.final.productId).name}
              </span>
            </div>
            <div className="px-4 py-3.5">
              <p className="truncate text-[14px] font-medium text-fg">{result.venue.name}</p>
              <p className="mt-0.5 flex items-center justify-between gap-3 text-[13px] text-fg-3">
                <span className="truncate">{result.venue.postcode ?? result.venue.address}</span>
                <span className="shrink-0">{ago(savedAt)}</span>
              </p>
            </div>
          </button>
        ))}
      </div>

      {open && (
        <Modal onClose={() => setOpenId(null)} label={open.venue.name}>
          <VenueResult
            result={open}
            onChange={onChange}
            onOutOfCredits={onOutOfCredits}
            onClose={() => setOpenId(null)}
          />
        </Modal>
      )}
    </section>
  );
}
