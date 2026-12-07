'use client';

import { useCallback, useEffect, useState } from 'react';
import { BeforeAfter } from '@/components/BeforeAfter';
import { CreditsBanner } from '@/components/CreditsBanner';
import { ProductRange } from '@/components/ProductRange';
import { RecentResults } from '@/components/RecentResults';
import { RunLedger } from '@/components/RunLedger';
import { StageRail } from '@/components/StageRail';
import { ActiveVenuePanel, VenueResult } from '@/components/VenueResult';
import { Button, Card, Eyebrow, Segmented } from '@/components/ui/primitives';
import { useHistory } from '@/hooks/useHistory';
import { useRun } from '@/hooks/useRun';
import type { VenueResult as Result } from '@/domain/types';

const VENUE_COUNTS = [1, 2, 3].map((value) => ({ value, label: value }));

export default function Page() {
  const { state, start, stop, reset, screeningStats, replaceResult } = useRun();
  const history = useHistory();
  const [target, setTarget] = useState(3);
  const running = state.status === 'running';
  const idle = state.status === 'idle';

  // Each out-of-credits event re-mounts the banner, so a dismissed one can reappear.
  const [creditsAlerts, setCreditsAlerts] = useState(0);
  const notifyOutOfCredits = useCallback(() => setCreditsAlerts((count) => count + 1), []);
  useEffect(() => {
    if (state.outOfCredits) notifyOutOfCredits();
  }, [state.outOfCredits, notifyOutOfCredits]);

  // Every delivered result is kept in this browser; `save` ignores repeats.
  const { save, update } = history;
  useEffect(() => {
    state.results.forEach((result) => void save(result));
  }, [state.results, save]);

  const changeRunResult = useCallback(
    (next: Result) => {
      void update(next);
      replaceResult(next);
    },
    [update, replaceResult],
  );

  const controls = (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-2.5">
        <span className="text-[13px] text-fg-2">Venues</span>
        <Segmented options={VENUE_COUNTS} value={target} onChange={setTarget} disabled={running} />
      </div>
      {running ? (
        <Button variant="outline" onClick={stop}>
          Stop
        </Button>
      ) : (
        <Button onClick={() => start(target)}>
          {idle ? 'Find venues' : 'Run again'}
          <Arrow />
        </Button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface/80 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between px-5 sm:px-8">
          <a
            href="/"
            onClick={(event) => {
              // A plain click stays in the app; modified clicks open a new tab as usual.
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
              event.preventDefault();
              reset();
              window.scrollTo({ top: 0 });
            }}
            className="-mx-1.5 flex items-center gap-2 rounded-lg px-1.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <Logo />
            <span className="text-[15px] font-semibold tracking-tight">Frontage AI</span>
          </a>
          {!idle && <div className="hidden sm:block">{controls}</div>}
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] space-y-10 px-5 pt-12 pb-24 sm:px-8">
        {idle ? (
          <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
            <div>
              <h1 className="max-w-[14ch] text-[clamp(2.25rem,5vw,3.5rem)] leading-[1.05] font-semibold tracking-[-0.03em] text-balance">
                Planters, placed on real London shopfronts.
              </h1>
              <p className="mt-4 max-w-[40ch] text-[16px] leading-relaxed text-fg-2">
                Finds independent venues with bare entrances and shows each one dressed with the
                client&apos;s planters.
              </p>
              <div className="mt-8">{controls}</div>
            </div>
            <figure className="w-full max-w-[460px] justify-self-center lg:justify-self-end">
              <BeforeAfter
                before="/examples/eshk-before.jpg"
                after="/examples/eshk-after.jpg"
                alt="ESHK Hair, Shoreditch"
              />
              <figcaption className="mt-3 flex items-center justify-between text-[13px] text-fg-3">
                <span>ESHK Hair, Shoreditch EC2A</span>
                <span>Drag to compare</span>
              </figcaption>
            </figure>
          </section>
        ) : (
          <div className="sm:hidden">{controls}</div>
        )}

        <StageRail state={state} />

        {state.error && (
          <Card className="border-bad/30 bg-bad-soft px-6 py-4">
            <p className="text-[14px] font-medium text-bad">Run failed</p>
            <p className="mt-1 text-[13px] text-fg-2">{state.error}</p>
          </Card>
        )}

        {idle && (
          <RecentResults
            items={history.items}
            onChange={(next) => void update(next)}
            onOutOfCredits={notifyOutOfCredits}
          />
        )}

        {idle ? (
          <section className="space-y-4">
            <h2 className="text-[16px] font-semibold tracking-tight">The planter range</h2>
            <ProductRange />
          </section>
        ) : (
          <>
            <Card className="grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
              {[
                { value: state.discovered, label: 'Found' },
                { value: state.shortlisted.length, label: 'Shortlisted' },
                { value: state.rejections.length, label: 'Rejected' },
                { value: state.results.length, label: 'Delivered' },
              ].map((stat) => (
                <div key={stat.label} className="px-6 py-5">
                  <p className="tnum text-[28px] leading-none font-semibold tracking-tight">
                    {stat.value}
                  </p>
                  <Eyebrow className="mt-2">{stat.label}</Eyebrow>
                </div>
              ))}
            </Card>

            {state.active && <ActiveVenuePanel active={state.active} />}

            {state.status === 'done' && state.results.length === 0 && !state.outOfCredits && (
              <Card className="px-6 py-8 text-center">
                <p className="text-[16px] font-semibold">No venue passed this time</p>
                <p className="mt-1 text-[14px] text-fg-2">
                  Every candidate was rejected below. Run again to sample other streets.
                </p>
              </Card>
            )}

            {state.results.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="text-[16px] font-semibold tracking-tight">Delivered</h2>
                  {state.summary && (
                    <span className="tnum text-[13px] text-fg-3">
                      {state.summary.accepted} of {state.summary.examined} ·{' '}
                      {(state.summary.durationMs / 1000).toFixed(0)}s
                    </span>
                  )}
                </div>
                <div className="space-y-6">
                  {state.results.map((result) => (
                    <VenueResult
                      key={result.venue.placeId}
                      result={result}
                      onChange={changeRunResult}
                      onOutOfCredits={notifyOutOfCredits}
                    />
                  ))}
                </div>
              </section>
            )}

            <RunLedger
              rejections={state.rejections}
              screening={screeningStats}
              notices={state.notices}
            />
          </>
        )}
      </main>

      {creditsAlerts > 0 && <CreditsBanner key={creditsAlerts} />}
    </div>
  );
}

function Arrow() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path d="M3 7h8m0 0L7.5 3.5M11 7l-3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Logo() {
  return (
    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand">
      <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden>
        <rect x="3.5" y="9" width="11" height="7" rx="1.2" fill="white" />
        <path
          d="M9 9V5.5m0 0c0-1.6-1.2-2.8-2.8-2.8M9 5.5c0-1.6 1.2-2.8 2.8-2.8"
          stroke="white"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
