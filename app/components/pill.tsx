import type { ComponentProps, ReactNode } from 'react';

type PillOptions = {
  size?: 'sm' | 'md';
  muted?: boolean;
  active?: boolean;
  className?: string;
};

type PillProps = ComponentProps<'button'> & PillOptions & { hitArea?: boolean };

/**
 * An operable small control: a filter, a toggle, a "sign in" affordance. Flat,
 * 6px radius, 1px --control border (the 3:1 border for things you press).
 * `active` fills it with ink, the same "this one is on" language as the tabs.
 * Read-only labels are Chip, not Pill.
 */
export function pillClassName({ size = 'sm', muted = false, active = false, className }: PillOptions = {}) {
  return [
    'inline-flex items-center justify-center whitespace-nowrap rounded-md border leading-none transition-colors duration-120 ease-out',
    size === 'sm' ? 'px-2.5 py-1.5 text-xs font-semibold' : 'px-3 py-2 text-sm font-semibold',
    muted
      ? 'border-hair bg-panel text-ink-3 cursor-default'
      : `cursor-pointer ${active ? 'border-ink bg-ink text-paper' : 'border-control bg-panel text-ink hover:bg-soft group-hover/pill:bg-soft'}`,
    className,
  ].filter(Boolean).join(' ');
}

export function Pill({ size = 'sm', muted = false, active = false, hitArea = false, className, type = 'button', children, ref, ...rest }: PillProps) {
  if (hitArea) {
    return (
      <button {...rest} ref={ref} type={type} className={['group/pill inline-flex min-h-11 min-w-11 items-center justify-center disabled:cursor-default', className].filter(Boolean).join(' ')}>
        <span className={pillClassName({ size, muted, active })}>{children}</span>
      </button>
    );
  }

  return <button {...rest} ref={ref} type={type} className={pillClassName({ size, muted, active, className })}>{children}</button>;
}

const chipTones = {
  neutral: 'bg-soft text-ink-2',
  ink: 'bg-ink text-paper',
  // The highlighter: a saved word, a selected phrase.
  mark: 'bg-mark text-ink',
  // Outlined accent for "needs attention" (a correction, an overdue card).
  alert: 'border border-accent text-accent-ink',
} as const;

/** A static label: a CEFR level, a part of speech, a count. Not clickable (use Pill). */
export function Chip({ tone = 'neutral', className, children }: { tone?: keyof typeof chipTones; className?: string; children: ReactNode }) {
  return (
    <span className={['inline-flex items-center gap-1 whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-semibold leading-snug', chipTones[tone], className].filter(Boolean).join(' ')}>
      {children}
    </span>
  );
}
