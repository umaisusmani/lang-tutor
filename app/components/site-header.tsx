'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { saveTimezone, signOut } from '@/app/auth/actions';
import { Brand } from '@/app/components/brand';
import { buttonClassName } from '@/app/components/button';
import { Icon, type IconName } from '@/app/components/glyph';
import { Select } from '@/app/components/select';
import { useInstallPrompt } from '@/app/hooks/use-install-prompt';
import type { RevealOrigin } from '@/app/hooks/use-theme';
import { CEFR_LEVELS, isCefrLevel, type CefrLevel } from '@/lib/prompts';

export type AppPage = 'chat' | 'vocab' | 'notes';

const TABS: { page: AppPage; href: string; label: string; icon: IconName }[] = [
  { page: 'chat', href: '/', label: 'Chat', icon: 'chat' },
  { page: 'vocab', href: '/vocab', label: 'Words', icon: 'words' },
  { page: 'notes', href: '/notes', label: 'Notes', icon: 'notes' },
];

function DueBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      className="bg-yellow text-on-bright inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-5 font-bold"
      aria-label={`${count} words ready to review`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

const THEME_CHOICES: { value: 'light' | 'dark' | null; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: null, label: 'Auto' },
];

const menuItemClass = 'text-ink hover:bg-soft flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm font-medium no-underline';

function AccountContent({ userEmail, userName, theme, onThemeChange, install, onNavigate }: {
  userEmail: string;
  userName: string | null;
  theme?: 'light' | 'dark' | null;
  onThemeChange?: (next: 'light' | 'dark' | null, origin?: RevealOrigin) => void;
  install: { canInstall: boolean; install: () => Promise<void> };
  onNavigate: () => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-0.5 px-2.5 py-2">
        <span className="text-ink truncate text-sm font-semibold">{userName ?? userEmail}</span>
        {userName && <span className="text-ink-2 truncate text-sm">{userEmail}</span>}
      </div>
      <div className="bg-hair my-1 h-px" />
      <Link href="/settings" onClick={onNavigate} className={menuItemClass}>
        <Icon name="sliders" size={18} className="text-ink-2" />
        Settings
      </Link>
      <Link href="/settings#password" onClick={onNavigate} className={menuItemClass}>
        <Icon name="lock" size={18} className="text-ink-2" />
        Change password
      </Link>
      <div role="radiogroup" aria-label="Theme" className="flex items-center gap-2.5 px-2.5 py-1.5">
        <Icon name="moon" size={18} className="text-ink-2" />
        <span aria-hidden className="text-ink flex-none text-sm font-medium">Theme</span>
        <div className="border-control ml-auto flex overflow-hidden rounded-md border">
          {THEME_CHOICES.map(({ value, label }) => {
            const checked = theme === value || (theme === undefined && value === null);
            return (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={checked}
                tabIndex={checked ? 0 : -1}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  const index = THEME_CHOICES.findIndex((choice) => choice.label === label);
                  const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
                  const next = THEME_CHOICES[(index + step + THEME_CHOICES.length) % THEME_CHOICES.length];
                  onThemeChange?.(next.value);
                  const radios = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="radio"]');
                  radios?.[THEME_CHOICES.indexOf(next)]?.focus();
                }}
                onClick={(event) => {
                  // Centre of the control, not the pointer: a keyboard click reports (0, 0).
                  const box = event.currentTarget.getBoundingClientRect();
                  onThemeChange?.(value, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
                }}
                className={`min-h-11 min-w-11 cursor-pointer px-2.5 text-sm font-semibold transition-colors ${
                  checked ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-soft hover:text-ink'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      {install.canInstall && (
        <button type="button" onClick={() => { void install.install(); onNavigate(); }} className={menuItemClass}>
          <Icon name="download" size={18} className="text-ink-2" />
          Install app
        </button>
      )}
      <form action={signOut}>
        <button type="submit" className={menuItemClass}>
          <Icon name="out" size={18} className="text-ink-2" />
          Sign out
        </button>
      </form>
    </>
  );
}

/**
 * The global bar, identical on Chat, Words and Notes: logo, three tabs, level,
 * Tools and the account menu. On a phone the tabs move to the bottom bar
 * (BottomNav) where a thumb reaches them, and this bar keeps only what is
 * needed at a glance. Chat-only controls (history, new chat) live on the chat's
 * own sub-bar, not here.
 */
export function SiteHeader({
  level,
  onLevelChange,
  userEmail,
  userName,
  theme,
  onThemeChange,
  activePage = 'chat',
  dueCount = 0,
  onOpenTools,
}: {
  level: CefrLevel;
  onLevelChange: (next: CefrLevel) => void;
  userEmail: string | null;
  userName: string | null;
  theme?: 'light' | 'dark' | null;
  onThemeChange?: (next: 'light' | 'dark' | null, origin?: RevealOrigin) => void;
  /** Which tab is current; null on pages that aren't one of the three (Settings). */
  activePage?: AppPage | null;
  /** Cards waiting in the review queue; the badge on the Words tab. */
  dueCount?: number;
  /** Opens the Translate / Ask panel. Omit and the Tools button is hidden. */
  onOpenTools?: () => void;
}) {
  const [accountOpen, setAccountOpen] = useState(false);
  // Lives here, not in the menu, so the browser's one-shot install offer isn't missed while the menu is closed.
  const install = useInstallPrompt({ menu: true });
  const accountTrigger = useRef<HTMLButtonElement>(null);
  const accountPanel = useRef<HTMLDivElement>(null);

  // Tell the server the learner's timezone once per browser session, so the
  // flashcard day rolls over at 4am where they are, not at 4am UTC.
  useEffect(() => {
    if (!userEmail) return;
    try {
      if (sessionStorage.getItem('starfinch_tz_synced')) return;
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (zone) void saveTimezone(zone);
      sessionStorage.setItem('starfinch_tz_synced', '1');
    } catch {
      // Storage or Intl unavailable: the profile keeps its current timezone.
    }
  }, [userEmail]);

  useEffect(() => {
    if (!accountOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        accountTrigger.current?.focus();
        setAccountOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [accountOpen]);

  useEffect(() => {
    if (accountOpen) accountPanel.current?.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus();
  }, [accountOpen]);

  function handleLevelChange(next: string) {
    if (isCefrLevel(next)) onLevelChange(next);
  }

  return (
    <header className="bg-paper border-hair sticky top-0 z-5 w-full flex-none border-b">
      <div className="mx-auto flex h-14 w-full max-w-[1240px] items-center gap-2 px-3 sm:gap-4 sm:px-6">
        <Brand compactOnMobile />

        {userEmail && (
          <nav aria-label="Main" className="ml-4 hidden h-full items-stretch gap-1 sm:flex">
            {TABS.map(({ page, href, label }) => (
              <Link
                key={page}
                href={href}
                aria-current={activePage === page ? 'page' : undefined}
                className={`relative -mb-px flex items-center gap-2 border-b-2 px-3.5 text-base no-underline transition-colors ${
                  activePage === page
                    ? 'border-ink text-ink font-bold'
                    : 'text-ink-2 hover:text-ink border-transparent font-medium'
                }`}
              >
                {label}
                {page === 'vocab' && <DueBadge count={dueCount} />}
              </Link>
            ))}
          </nav>
        )}

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div className="flex items-center gap-2">
            <span className="text-ink-2 hidden text-sm sm:inline" aria-hidden="true">Level</span>
            <Select
              variant="pill"
              selectClassName="w-[64px]"
              value={level}
              onValueChange={handleLevelChange}
              aria-label="Proficiency"
              options={CEFR_LEVELS.map((l) => ({ value: l, label: l }))}
            />
          </div>

          {onOpenTools && (
            <button
              type="button"
              aria-label="Open learning tools"
              aria-controls="chat-side-panel"
              onClick={onOpenTools}
              className={buttonClassName('ghost', 'md', 'min-w-11 gap-2 !px-2.5 sm:!px-3')}
            >
              <Icon name="panel" size={20} />
              <span className="hidden sm:inline">Tools</span>
            </button>
          )}

          {userEmail ? (
            <div
              className="relative"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setAccountOpen(false);
              }}
            >
              <button
                ref={accountTrigger}
                type="button"
                aria-label="Account options"
                aria-controls="account-panel"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((value) => !value)}
                className="hover:bg-soft flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-md px-1.5 transition-colors sm:pr-2.5"
              >
                <span
                  aria-hidden
                  className="bg-accent text-on-accent flex h-8 w-8 items-center justify-center rounded-md text-base font-bold uppercase"
                >
                  {(userName ?? userEmail).charAt(0)}
                </span>
                <span className="text-ink hidden max-w-[120px] truncate text-base font-semibold sm:block">
                  {userName ?? userEmail}
                </span>
                <Icon name="down" size={16} className="text-ink-2 hidden sm:block" />
              </button>

              {accountOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close menu"
                    tabIndex={-1}
                    onClick={() => { setAccountOpen(false); accountTrigger.current?.focus(); }}
                    className="fixed inset-0 z-10 cursor-default"
                  />
                  <div
                    id="account-panel"
                    ref={accountPanel}
                    role="region"
                    aria-label="Account options"
                    className="border-hair bg-panel absolute right-0 z-20 mt-1 flex w-[250px] max-w-[calc(100vw-1.5rem)] animate-[fade-rise_160ms_ease-out] flex-col rounded-lg border p-1.5 shadow-float"
                  >
                    <AccountContent
                      userEmail={userEmail}
                      userName={userName}
                      theme={theme}
                      onThemeChange={onThemeChange}
                      install={install}
                      onNavigate={() => setAccountOpen(false)}
                    />
                  </div>
                </>
              )}
            </div>
          ) : (
            <Link href="/login" className={buttonClassName('primary', 'md')}>Sign in</Link>
          )}
        </div>
      </div>
    </header>
  );
}

/**
 * The phone's tab bar. `fixed` for pages that scroll as a document (Words,
 * Notes); `flow` for the chat, which is a fixed-height column where the bar is
 * simply its last row, so the composer sits directly above it and nothing
 * needs a magic bottom padding. Honors the home-indicator safe area either way.
 */
export function BottomNav({ activePage, dueCount = 0, placement = 'fixed' }: {
  activePage: AppPage | null;
  dueCount?: number;
  placement?: 'fixed' | 'flow';
}) {
  return (
    <nav
      aria-label="Mobile navigation"
      className={`bg-paper border-hair z-10 flex w-full flex-none border-t pb-[env(safe-area-inset-bottom)] sm:hidden ${
        placement === 'fixed' ? 'fixed inset-x-0 bottom-0' : ''
      }`}
    >
      {TABS.map(({ page, href, label, icon }) => (
        <Link
          key={page}
          href={href}
          aria-current={activePage === page ? 'page' : undefined}
          className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs no-underline ${
            activePage === page ? 'text-ink font-bold' : 'text-ink-2 font-medium'
          }`}
        >
          {activePage === page && <span aria-hidden="true" className="bg-ink absolute inset-x-6 top-0 h-0.5" />}
          <span className="relative">
            <Icon name={icon} size={22} />
            {page === 'vocab' && dueCount > 0 && (
              <span
                className="bg-yellow text-on-bright absolute -top-1.5 -right-3 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-xs leading-4 font-bold"
                aria-label={`${dueCount} words ready to review`}
              >
                {dueCount > 99 ? '99+' : dueCount}
              </span>
            )}
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}
