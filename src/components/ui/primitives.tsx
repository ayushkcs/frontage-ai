'use client';

/**
 * Shared primitives. Everything else is composed from these so spacing,
 * weight and colour stay consistent without a component library.
 */
import clsx from 'clsx';
import type { ReactNode } from 'react';

export function Button({
  children,
  onClick,
  disabled,
  variant = 'solid',
  size = 'md',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'solid' | 'outline';
  size?: 'sm' | 'md';
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'inline-flex items-center gap-2 font-medium transition-colors duration-150',
        size === 'md' ? 'h-10 rounded-[10px] px-4 text-[14px]' : 'h-8 rounded-lg px-3 text-[13px]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'solid'
          ? 'bg-brand text-white hover:bg-brand-hover'
          : 'border border-line-strong bg-surface text-fg hover:bg-sunken',
      )}
    >
      {children}
    </button>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={clsx('rounded-2xl border border-line bg-surface shadow-card', className)}
    >
      {children}
    </section>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={clsx('eyebrow', className)}>{children}</p>;
}

/** A 0–1 model score, shown as a value and a proportional bar. */
export function Score({ label, value, floor }: { label: string; value: number; floor?: number }) {
  const pass = floor === undefined || value >= floor;
  return (
    <div className="flex items-center gap-3">
      <span className="w-[112px] shrink-0 text-[13px] text-fg-2">{label}</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
        <span
          className={clsx('block h-full rounded-full', pass ? 'bg-ok' : 'bg-bad')}
          style={{ width: `${Math.max(2, Math.round(value * 100))}%` }}
        />
      </span>
      <span
        className={clsx(
          'tnum w-9 shrink-0 text-right text-[13px] font-medium',
          pass ? 'text-fg' : 'text-bad',
        )}
      >
        {value.toFixed(2)}
      </span>
    </div>
  );
}

export function Tag({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accept' | 'reject' | 'measure';
}) {
  return (
    <span
      className={clsx(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap',
        tone === 'accept' && 'bg-ok-soft text-ok',
        tone === 'reject' && 'bg-bad-soft text-bad',
        tone === 'measure' && 'bg-warn-soft text-warn',
        tone === 'neutral' && 'bg-sunken text-fg-2',
      )}
    >
      {children}
    </span>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Eyebrow>{label}</Eyebrow>
      <p className="mt-1 text-[13px] leading-relaxed text-fg">{children}</p>
    </div>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  disabled,
  size = 'md',
}: {
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="radiogroup"
      className={clsx(
        'inline-flex items-center rounded-[10px] border border-line bg-sunken p-0.5',
        size === 'md' ? 'h-10' : 'h-8',
      )}
    >
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={clsx(
            'h-full rounded-lg px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
            value === option.value
              ? 'bg-surface text-fg shadow-card'
              : 'text-fg-3 hover:text-fg',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
