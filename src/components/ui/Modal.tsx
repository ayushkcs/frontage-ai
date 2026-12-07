'use client';

/**
 * Native modal dialog: focus trap, Escape and top layer for free. Mount it to
 * open, unmount it to close; a backdrop click or Escape calls onClose.
 */
import { useEffect, useRef } from 'react';
import clsx from 'clsx';

export function Modal({
  children,
  onClose,
  label,
  className,
}: {
  children: React.ReactNode;
  onClose: () => void;
  label?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    // No dialog.close() here: its 'close' event fires asynchronously and would
    // call onClose after a remount (React StrictMode runs effects twice in dev).
    // Unmounting removes the element, which takes it out of the top layer.
    return () => {
      root.style.overflow = previous;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog element itself.
        if (event.target === event.currentTarget) onClose();
      }}
      className={clsx(
        'm-auto max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-transparent p-0 backdrop:bg-black/45 backdrop:backdrop-blur-sm',
        className ?? 'w-[min(1120px,calc(100%-2rem))]',
      )}
    >
      {children}
    </dialog>
  );
}

/** The round close button used in the top-right corner of a modal's content. */
export function CloseButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={onClick}
      className={clsx(
        'flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-sunken hover:text-fg',
        className,
      )}
    >
      <svg width="12" height="12" viewBox="0 0 10 10" fill="none" aria-hidden>
        <path d="m2 2 6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </button>
  );
}
