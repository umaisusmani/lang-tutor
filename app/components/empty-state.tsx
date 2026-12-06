import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/app/components/glyph';

/**
 * What a list shows when it has nothing yet. An empty list is the moment the
 * app teaches what the page is for, so it says what goes here and offers the
 * one action that fills it, rather than just "No items".
 */
export function EmptyState({ icon, title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border-hair bg-panel flex flex-col items-center gap-3 rounded-lg border px-6 py-10 text-center">
      {icon ? (
        <span className="bg-soft text-ink-2 flex h-11 w-11 items-center justify-center rounded-md">
          <Icon name={icon} size={22} />
        </span>
      ) : null}
      <h2 className="font-display text-ink text-2xl leading-tight">{title}</h2>
      {children ? <p className="text-ink-2 max-w-sm text-base">{children}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
