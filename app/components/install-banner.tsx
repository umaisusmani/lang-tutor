'use client';

import { Button } from '@/app/components/button';
import { Icon } from '@/app/components/glyph';
import { activeLanguage } from '@/lib/languages';
import { useInstallPrompt } from '@/app/hooks/use-install-prompt';

/**
 * A slim strip under the header, in the page flow. It used to be a pill fixed
 * over the bottom of the conversation, which sat on top of the thread and the
 * composer and could not be scrolled past. In flow, it takes its own row, never
 * covers a message, and "Not now" is remembered for two weeks (the hook).
 */
export function InstallBanner() {
  const { canInstall, install, dismiss } = useInstallPrompt();

  if (!canInstall) return null;

  return (
    <div className="border-hair bg-soft mx-auto flex w-full max-w-[1080px] animate-[fade-rise_160ms_ease-out] items-center gap-3 rounded-lg border px-3 py-2 sm:hidden">
      <span aria-hidden className="bg-yellow text-on-bright font-display flex h-8 w-8 flex-none items-center justify-center rounded-md text-xl leading-none">S</span>
      <p className="text-ink min-w-0 flex-1 text-sm leading-snug">Add {activeLanguage.appName} to your home screen</p>
      <Button type="button" variant="primary" size="sm" onClick={() => void install()} aria-label={`Install ${activeLanguage.appName}`}>
        Install
      </Button>
      <Button type="button" variant="ghost" size="sm" aria-label="Not now" onClick={dismiss} className="!px-2">
        <Icon name="x" size={18} />
      </Button>
    </div>
  );
}
