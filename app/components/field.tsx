import type { ReactNode } from 'react';

/**
 * The one text-input look. A 1px --control border (3:1 against the panel, so
 * the field's edge is findable), ink on focus plus a --mark halo, accent when
 * invalid. The invalid state hangs off `aria-invalid`, so setting the attribute
 * for assistive tech is also what colours it: the two can't drift apart.
 *
 * Use on <input>, <textarea> and a <select>'s trigger alike.
 */
export const inputClassName =
  'w-full min-h-11 rounded-md border border-control bg-panel px-3 py-2 text-base text-ink placeholder:text-ink-3 transition-colors duration-120 focus:border-ink focus:outline-none focus:ring-3 focus:ring-mark aria-[invalid=true]:border-accent disabled:cursor-default disabled:opacity-50';

/**
 * A labelled form field: sentence-case label above, optional hint, and an error
 * below that is announced when it appears. Pass the control as children and give
 * it the same `id` as `htmlFor`, and `aria-describedby={`${htmlFor}-msg`}` when
 * there is a hint or error, so the label and message are wired to the control.
 */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  trailing,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** Right-aligned content on the label line, e.g. "Forgot password?". */
  trailing?: ReactNode;
  children: ReactNode;
}) {
  const message = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-sm font-semibold text-ink">{label}</label>
        {trailing}
      </div>
      {children}
      {message ? (
        <p
          id={`${htmlFor}-msg`}
          role={error ? 'alert' : undefined}
          className={`text-sm ${error ? 'text-accent-ink' : 'text-ink-2'}`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
