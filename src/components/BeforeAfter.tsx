'use client';

/**
 * Drag-to-compare viewer.
 *
 * The claim this prototype makes is that only the planters changed, so the
 * interface should let anyone test that directly rather than asking them to
 * trust two images side by side. That only works if the two layers are
 * pixel-aligned and uncropped, which needs care:
 *
 *   - The container takes its shape from the composite itself. An earlier
 *     version hardcoded a 3:2 box with `object-cover`, which silently cropped
 *     a third off the top and bottom of every square frontage and made the
 *     planters look far larger than they were rendered.
 *   - The original is overlaid in the identical box and revealed with
 *     `clip-path`, so the two layers cannot drift apart. The earlier version
 *     sized the original from `clientWidth` read during render — undefined on
 *     first paint — so the layers were scaled differently and objects appeared
 *     to jump as the handle moved.
 */
import { useCallback, useRef, useState } from 'react';

export function BeforeAfter({
  before,
  after,
  alt,
}: {
  before: string;
  after: string;
  alt: string;
}) {
  const [position, setPosition] = useState(52);
  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const moveTo = useCallback((clientX: number) => {
    const bounds = frame.current?.getBoundingClientRect();
    if (!bounds || bounds.width === 0) return;
    const ratio = ((clientX - bounds.left) / bounds.width) * 100;
    setPosition(Math.min(100, Math.max(0, ratio)));
  }, []);

  return (
    <div
      ref={frame}
      className="relative w-full cursor-ew-resize touch-none select-none overflow-hidden rounded-xl bg-sunken"
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        moveTo(event.clientX);
      }}
      onPointerMove={(event) => dragging.current && moveTo(event.clientX)}
      onPointerUp={() => {
        dragging.current = false;
      }}
    >
      {/* The composite defines the box; nothing is cropped. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={after}
        alt={`${alt} with planters installed`}
        className="block w-full"
        draggable={false}
      />

      {/* The original fills the identical box and is revealed from the left. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={before}
        alt={`${alt} as captured`}
        className="absolute inset-0 block h-full w-full"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        draggable={false}
      />

      <div
        className="pointer-events-none absolute inset-y-0 w-px bg-white"
        style={{ left: `${position}%` }}
      >
        <span className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-fg shadow-[0_2px_8px_rgb(0_0_0/0.25)]">
          <svg width="15" height="11" viewBox="0 0 15 11" fill="none" aria-hidden>
            <path
              d="M5 1 1 5.5 5 10M10 1l4 4.5-4 4.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </div>

      <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/55 px-2.5 py-1 text-[12px] font-medium text-white backdrop-blur-sm">
        Before
      </span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/55 px-2.5 py-1 text-[12px] font-medium text-white backdrop-blur-sm">
        After
      </span>
    </div>
  );
}
