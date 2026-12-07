'use client';

/**
 * Shown when the AI Gateway balance runs out mid-run. It floats rather than
 * sitting in the flow so it is seen wherever the user has scrolled to, and it
 * stays until dismissed: this is not a transient toast, the run cannot proceed.
 */
import { useState } from 'react';

const OWNER_EMAIL = 'kayush2k02@gmail.com';
const MAILTO = `mailto:${OWNER_EMAIL}?subject=${encodeURIComponent('Frontage AI: image generation credits')}`;

export function CreditsBanner() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
      <div
        role="alert"
        className="rise pointer-events-auto flex w-full max-w-[520px] items-start gap-3 rounded-xl border border-warn/25 bg-surface py-3.5 pr-3 pl-4 shadow-[0_16px_40px_-12px_rgb(20_20_19/0.25),0_2px_6px_rgb(20_20_19/0.06)]"
      >
        <span className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-warn-soft text-warn">
          <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden>
            <path d="M7 4.2v3.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="7" cy="10" r="0.9" fill="currentColor" />
          </svg>
        </span>
        <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-fg-2">
          <span className="font-medium text-fg">Out of credits for image generation.</span> Please
          contact the owner at{' '}
          <a
            href={MAILTO}
            className="font-medium text-brand underline decoration-brand/30 underline-offset-2 hover:decoration-brand"
          >
            {OWNER_EMAIL}
          </a>
          .
        </p>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => setDismissed(true)}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-sunken hover:text-fg"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
            <path d="m2 2 6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
