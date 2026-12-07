'use client';

/**
 * One "Download" control per result, opening three choices. Each choice has a
 * small layout glyph so the difference reads at a glance, and the button
 * reports what happened (preparing, saved) instead of leaving the user to
 * check their downloads folder.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import clsx from 'clsx';
import { composeExport, saveUrl, slugify, type ExportFrame } from '@/lib/download';

type Choice = 'before' | 'after' | 'both';
type Phase = 'idle' | 'busy' | 'saved' | 'failed';

const OPTIONS: ReadonlyArray<{ id: Choice; label: string; hint: string; glyph: ReactNode }> = [
  { id: 'before', label: 'Before', hint: 'Original photo', glyph: <Glyph frames={['before']} /> },
  { id: 'after', label: 'After', hint: 'With planters', glyph: <Glyph frames={['after']} /> },
  {
    id: 'both',
    label: 'Before & after',
    hint: 'Side by side',
    glyph: <Glyph frames={['before', 'after']} />,
  },
];

export function DownloadMenu({
  before,
  after,
  venueName,
  venueAddress,
}: {
  before: string;
  after: string;
  venueName: string;
  venueAddress: string;
}) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    items.current[0]?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  useEffect(() => {
    if (phase !== 'saved' && phase !== 'failed') return;
    const timer = setTimeout(() => setPhase('idle'), 1800);
    return () => clearTimeout(timer);
  }, [phase]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = items.current.findIndex((item) => item === document.activeElement);
    const count = OPTIONS.length;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      items.current[(index + 1) % count]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items.current[(index - 1 + count) % count]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const download = async (choice: Choice) => {
    close();
    const base = slugify(venueName);
    setPhase('busy');
    try {
      const frames: ExportFrame[] = [];
      if (choice !== 'after') frames.push({ src: before, label: 'Before' });
      if (choice !== 'before') frames.push({ src: after, label: 'After' });
      const blob = await composeExport({ frames, title: venueName, subtitle: venueAddress });
      const url = URL.createObjectURL(blob);
      const suffix = choice === 'both' ? 'before-after' : choice;
      saveUrl(url, `${base}-${suffix}.jpg`);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setPhase('saved');
    } catch {
      setPhase('failed');
    }
  };

  return (
    <div ref={root} className="relative h-fit shrink-0">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={phase === 'busy'}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={clsx(
          'inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
          phase === 'saved'
            ? 'border-ok/30 bg-ok-soft text-ok'
            : phase === 'failed'
              ? 'border-bad/30 bg-bad-soft text-bad'
              : 'border-line-strong bg-surface text-fg hover:bg-sunken',
          open && 'bg-sunken',
        )}
      >
        {phase === 'saved' ? <CheckIcon /> : <DownloadIcon />}
        <span aria-live="polite">
          {phase === 'busy' ? 'Preparing…' : phase === 'saved' ? 'Saved' : phase === 'failed' ? 'Failed' : 'Download'}
        </span>
        {phase === 'idle' && <Chevron open={open} />}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Download images"
          onKeyDown={onMenuKey}
          className="rise absolute top-full right-0 z-20 mt-2 w-[248px] rounded-xl border border-line bg-surface p-1.5 shadow-[0_12px_32px_-8px_rgb(20_20_19/0.18),0_2px_6px_rgb(20_20_19/0.06)]"
        >
          {OPTIONS.map((option, index) => (
            <button
              key={option.id}
              ref={(node) => {
                items.current[index] = node;
              }}
              type="button"
              role="menuitem"
              onClick={() => download(option.id)}
              className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left outline-none hover:bg-sunken focus-visible:bg-sunken"
            >
              {option.glyph}
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium text-fg">{option.label}</span>
                <span className="block text-[12px] text-fg-3">{option.hint}</span>
              </span>
              <span className="text-[11px] font-medium text-fg-3">JPG</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A tiny picture of the file's layout: grey for the original, green for the composite. */
function Glyph({ frames }: { frames: ReadonlyArray<'before' | 'after'> }) {
  const width = frames.length === 1 ? 16 : 13;
  return (
    <span className="flex h-9 w-11 shrink-0 items-center justify-center gap-[3px] rounded-md border border-line bg-canvas">
      {frames.map((frame, index) => (
        <span
          key={index}
          style={{ width }}
          className={clsx(
            'relative h-4 overflow-hidden rounded-[3px]',
            frame === 'before' ? 'bg-line-strong' : 'bg-brand/80',
          )}
        >
          {frame === 'after' && (
            <span className="absolute bottom-0.5 left-1/2 h-1.5 w-1 -translate-x-1/2 rounded-[1px] bg-white/90" />
          )}
        </span>
      ))}
    </span>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path d="M7 2v7m0 0L4 6m3 3 3-3M2.5 11.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path d="M3 7.3 5.8 10 11 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="none"
      aria-hidden
      className={clsx('-mr-0.5 text-fg-3 transition-transform', open && 'rotate-180')}
    >
      <path d="m2.5 4 2.5 2.5L7.5 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
