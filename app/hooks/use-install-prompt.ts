'use client';

import { useEffect, useState } from 'react';

import { activeLanguage } from '@/lib/languages';
import { useConfirm } from '@/app/components/confirm-modal';

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type InstallMode = 'hidden' | 'browser' | 'ios';

// The browser's install offer is single-use, but the banner and the account menu
// each hold a copy of it; whichever uses it tells the other to drop theirs.
const USED_EVENT = 'starvogel:install-used';

// Route navigation can remount the header without starting a new page load.
let dismissedThisPageLoad = false;

// "Not now" has to outlive a reload, or the strip comes back on every visit and
// the learner learns to ignore it. Fourteen days: long enough to stop nagging,
// short enough to ask again once they've had time to get attached to the app.
const DISMISSED_KEY = 'starvogel_install_dismissed_at';
const DISMISS_FOR_MS = 14 * 24 * 60 * 60 * 1000;

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISSED_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_FOR_MS;
  } catch {
    return false;
  }
}

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * `menu: true` is the account-menu entry: an explicit "Install app" tap, so it
 * ignores the banner's 14-day "Not now" and works on any viewport (desktop
 * Chrome can install too). The banner keeps the phone-only, dismissible rules.
 */
export function useInstallPrompt({ menu = false }: { menu?: boolean } = {}) {
  const confirm = useConfirm();
  const [mode, setMode] = useState<InstallMode>('hidden');
  const [promptEvent, setPromptEvent] = useState<InstallEvent | null>(null);
  const [dismissed, setDismissed] = useState(() => !menu && (dismissedThisPageLoad || dismissedRecently()));

  useEffect(() => {
    const displayMode = window.matchMedia?.('(display-mode: standalone)');
    const phone = menu ? null : window.matchMedia?.('(max-width: 640px)');
    const wide = () => menu || Boolean(phone?.matches);
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const installed = () => {
      setPromptEvent(null);
      setMode('hidden');
    };
    const onDisplayModeChange = () => {
      if (isStandalone()) installed();
    };
    const onPhoneChange = () => {
      if (!wide() || isStandalone()) {
        setMode('hidden');
        return;
      }
      setMode(promptEvent ? 'browser' : ios ? 'ios' : 'hidden');
    };
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      if (isStandalone()) return;
      setPromptEvent(event as InstallEvent);
      setMode(wide() ? 'browser' : 'hidden');
    };

    if (ios) {
      queueMicrotask(onPhoneChange);
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', installed);
    window.addEventListener(USED_EVENT, installed);
    displayMode?.addEventListener?.('change', onDisplayModeChange);
    phone?.addEventListener?.('change', onPhoneChange);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', installed);
      window.removeEventListener(USED_EVENT, installed);
      displayMode?.removeEventListener?.('change', onDisplayModeChange);
      phone?.removeEventListener?.('change', onPhoneChange);
    };
  }, [promptEvent, menu]);

  async function install() {
    if (dismissed || (!menu && !window.matchMedia?.('(max-width: 640px)').matches)) return;
    if (isStandalone()) {
      setMode('hidden');
      return;
    }
    if (mode === 'ios') {
      await confirm({
        title: `Install ${activeLanguage.appName}`,
        description: 'Tap the Share button, then "Add to Home Screen".',
        confirmLabel: 'Got it',
        cancelLabel: 'Close',
      });
      return;
    }
    if (mode === 'browser' && promptEvent) {
      try {
        await promptEvent.prompt();
        await promptEvent.userChoice;
      } catch {
        // An offer already used elsewhere rejects; either way it's spent.
      }
      setPromptEvent(null);
      setMode('hidden');
      window.dispatchEvent(new Event(USED_EVENT));
    }
  }

  function dismiss() {
    dismissedThisPageLoad = true;
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      // Private mode / storage off: the in-memory flag still covers this page load.
    }
    setDismissed(true);
  }

  return { canInstall: !dismissed && mode !== 'hidden', install, dismiss };
}
