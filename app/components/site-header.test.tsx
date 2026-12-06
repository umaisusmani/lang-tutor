import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { ConfirmProvider } from '@/app/components/confirm-modal';
import { BottomNav, SiteHeader, type AppPage } from '@/app/components/site-header';
import type { CefrLevel } from '@/lib/prompts';

vi.mock('@/app/auth/actions', () => ({ saveTimezone: vi.fn(), signOut: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderHeader({
  userEmail = 'learner@example.com',
  dueCount = 0,
  onLevelChange = vi.fn(),
  onOpenTools,
  activePage = 'chat',
  theme,
  onThemeChange = vi.fn(),
}: {
  userEmail?: string | null;
  dueCount?: number;
  onLevelChange?: (next: CefrLevel) => void;
  onOpenTools?: () => void;
  activePage?: AppPage;
  theme?: 'light' | 'dark' | null;
  onThemeChange?: (next: 'light' | 'dark' | null) => void;
} = {}) {
  render(
    <ConfirmProvider><SiteHeader
      level="A2"
      onLevelChange={onLevelChange}
      userEmail={userEmail}
      userName="Learner"
      dueCount={dueCount}
      activePage={activePage}
      onOpenTools={onOpenTools}
      theme={theme}
      onThemeChange={onThemeChange}
    /></ConfirmProvider>,
  );
}

function openAccount() {
  fireEvent.click(screen.getByRole('button', { name: 'Account options' }));
  return screen.getByRole('region', { name: 'Account options' });
}

test('the main tabs are Chat, Words and Notes, with the current page marked and the due badge on Words', () => {
  renderHeader({ activePage: 'vocab', dueCount: 3 });
  const nav = screen.getByRole('navigation', { name: 'Main' });
  expect(within(nav).getByRole('link', { name: 'Chat' })).toHaveAttribute('href', '/');
  expect(within(nav).getByRole('link', { name: 'Chat' })).not.toHaveAttribute('aria-current');
  const words = within(nav).getByRole('link', { name: /Words/ });
  expect(words).toHaveAttribute('href', '/vocab');
  expect(words).toHaveAttribute('aria-current', 'page');
  expect(within(words).getByLabelText('3 words ready to review')).toHaveTextContent('3');
  expect(within(nav).getByRole('link', { name: 'Notes' })).toHaveAttribute('href', '/notes');
});

test('account menu holds settings, change password, the theme choice and sign out', () => {
  renderHeader();
  const account = openAccount();
  expect(within(account).getByText('Learner')).toBeInTheDocument();
  expect(within(account).getByText('learner@example.com')).toBeInTheDocument();
  expect(within(account).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  expect(within(account).getByRole('link', { name: 'Change password' })).toHaveAttribute('href', '/settings#password');
  expect(within(account).getByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument();
  expect(within(account).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  // Install only shows when the browser has offered it.
  expect(within(account).queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();
});

test('theme is a Light / Dark / Auto choice; no stored choice reads as Auto, and picking reports the choice', () => {
  const onThemeChange = vi.fn();
  renderHeader({ theme: null, onThemeChange });
  const group = within(openAccount()).getByRole('radiogroup', { name: 'Theme' });
  expect(within(group).getByRole('radio', { name: 'Auto' })).toHaveAttribute('aria-checked', 'true');
  expect(within(group).getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(within(group).getByRole('radio', { name: 'Dark' }));
  expect(onThemeChange).toHaveBeenCalledWith('dark', expect.objectContaining({ x: expect.any(Number) }));
  fireEvent.click(within(group).getByRole('radio', { name: 'Auto' }));
  expect(onThemeChange).toHaveBeenLastCalledWith(null, expect.anything());
});

test('a stored dark choice shows Dark as selected', () => {
  renderHeader({ theme: 'dark' });
  const group = within(openAccount()).getByRole('radiogroup', { name: 'Theme' });
  expect(within(group).getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
  expect(within(group).getByRole('radio', { name: 'Auto' })).toHaveAttribute('aria-checked', 'false');
});

test('Install app appears in the account menu once the browser offers the install prompt, and runs it', async () => {
  const prompt = vi.fn().mockResolvedValue(undefined);
  renderHeader();
  const offered = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt, userChoice: Promise.resolve({ outcome: 'accepted' as const }),
  });
  await act(async () => { window.dispatchEvent(offered); });
  const install = within(openAccount()).getByRole('button', { name: 'Install app' });
  await act(async () => { fireEvent.click(install); });
  expect(prompt).toHaveBeenCalledOnce();
});

test('Escape closes the account menu and returns focus to its trigger', () => {
  renderHeader();
  openAccount();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('region', { name: 'Account options' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Account options' })).toHaveFocus();
});

test('opening the account menu moves focus into it', () => {
  renderHeader();
  const account = openAccount();
  expect(within(account).getByRole('link', { name: 'Settings' })).toHaveFocus();
});

test('outside click closes account and returns focus to its trigger', () => {
  renderHeader();
  openAccount();
  fireEvent.click(screen.getByRole('button', { name: 'Close menu' }));
  expect(screen.queryByRole('region', { name: 'Account options' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Account options' })).toHaveFocus();
});

test('proficiency can be changed from the header', () => {
  const onLevelChange = vi.fn();
  renderHeader({ onLevelChange });
  fireEvent.click(screen.getByRole('button', { name: 'Proficiency: A2' }));
  fireEvent.click(screen.getByRole('option', { name: 'B1' }));
  expect(onLevelChange).toHaveBeenCalledWith('B1');
});

test('the Tools button appears only when the page can open the tools, and opens them', () => {
  const onOpenTools = vi.fn();
  renderHeader({ onOpenTools });
  fireEvent.click(screen.getByRole('button', { name: 'Open learning tools' }));
  expect(onOpenTools).toHaveBeenCalledOnce();
  cleanup();
  renderHeader();
  expect(screen.queryByRole('button', { name: 'Open learning tools' })).not.toBeInTheDocument();
});

test('anonymous header offers proficiency and sign in, with no tabs or account menu', () => {
  renderHeader({ userEmail: null });
  expect(screen.getByRole('button', { name: 'Proficiency: A2' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  expect(screen.queryByRole('button', { name: 'Account options' })).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
});

test('the phone tab bar has three tabs, marks the current one and carries the due badge', () => {
  render(<BottomNav activePage="vocab" dueCount={7} />);
  const nav = screen.getByRole('navigation', { name: 'Mobile navigation' });
  expect(nav).toHaveClass('sm:hidden', 'fixed');
  expect(within(nav).getByRole('link', { name: 'Chat' })).not.toHaveAttribute('aria-current');
  const words = within(nav).getByRole('link', { name: /Words/ });
  expect(words).toHaveAttribute('aria-current', 'page');
  expect(within(words).getByLabelText('7 words ready to review')).toHaveTextContent('7');
  expect(within(nav).getByRole('link', { name: 'Notes' })).toHaveAttribute('href', '/notes');
});

test('on the chat the tab bar sits in the page flow instead of floating over the composer', () => {
  render(<BottomNav activePage="chat" placement="flow" />);
  expect(screen.getByRole('navigation', { name: 'Mobile navigation' })).not.toHaveClass('fixed');
});

test('theme options are one tab stop; arrow keys move the choice', () => {
  const onThemeChange = vi.fn();
  renderHeader({ theme: 'light', onThemeChange });
  const group = within(openAccount()).getByRole('radiogroup', { name: 'Theme' });
  const light = within(group).getByRole('radio', { name: 'Light' });
  expect(light).toHaveAttribute('tabindex', '0');
  expect(within(group).getByRole('radio', { name: 'Dark' })).toHaveAttribute('tabindex', '-1');
  fireEvent.keyDown(light, { key: 'ArrowRight' });
  expect(onThemeChange).toHaveBeenCalledWith('dark');
  fireEvent.keyDown(light, { key: 'ArrowLeft' });
  expect(onThemeChange).toHaveBeenLastCalledWith(null);
});
