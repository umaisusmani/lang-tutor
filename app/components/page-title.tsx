import type { ReactNode } from 'react';

/**
 * The title block at the top of a page body (Words, Notes, Settings): the
 * condensed display voice, an optional one-line description, and a slot on the
 * right for the page's primary action. The slot drops below the title on a
 * narrow screen instead of squeezing it.
 */
export function PageTitle({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
      <div className="min-w-0">
        <h1 className="font-display text-ink text-4xl leading-none">{title}</h1>
        {description ? <p className="text-ink-2 mt-2 max-w-prose text-base">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-none items-center gap-2">{actions}</div> : null}
    </div>
  );
}
