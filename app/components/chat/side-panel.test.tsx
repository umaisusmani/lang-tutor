import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { ChatSidePanel } from '@/app/components/chat/side-panel';

const showModalDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const scrollToDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
});

afterEach(() => {
  cleanup();
  if (showModalDescriptor) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', showModalDescriptor);
  else delete (HTMLDialogElement.prototype as { showModal?: () => void }).showModal;
  if (scrollToDescriptor) Object.defineProperty(HTMLElement.prototype, 'scrollTo', scrollToDescriptor);
  else delete (HTMLElement.prototype as { scrollTo?: () => void }).scrollTo;
  vi.unstubAllGlobals();
});

function setup() {
  render(
    <ChatSidePanel
      open
      messages={[]}
      level="A1"
      remaining={10}
      canSave
      isSaved={() => false}
      onSaveWord={vi.fn()}
      quota={{ remaining: 10, cap: 50, reason: null, resetsAt: '2026-11-02T00:00:00.000Z' }}
      onQuotaChange={vi.fn()}
      onQuotaRefresh={vi.fn().mockResolvedValue(undefined)}
      onAuthRequired={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  return userEvent.click(screen.getByRole('tab', { name: 'Translate' }));
}

test('clear empties the draft and result and restores focus', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    translation: 'laufen',
    entry: { word: 'laufen', lemma: 'laufen', translation: 'to run', lemmaTranslation: 'to run' },
  }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await setup();
  const textarea = screen.getByRole('textbox', { name: 'Text to translate from English' });
  const clear = screen.getByRole('button', { name: 'Clear' });
  expect(clear).toBeDisabled();
  await userEvent.type(textarea, 'run');
  await userEvent.click(screen.getByRole('button', { name: 'Translate' }));
  expect(await screen.findByRole('button', { name: 'laufen' })).toBeInTheDocument();
  await userEvent.click(clear);
  expect(textarea).toHaveValue('');
  expect(textarea).toHaveFocus();
  expect(screen.queryByRole('button', { name: 'laufen' })).not.toBeInTheDocument();
  expect(screen.getByText('Your translation appears here.')).toBeInTheDocument();
  expect(clear).toBeDisabled();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('clear cancels an in-flight translation and ignores its late response', async () => {
  let resolveFetch!: (response: Response) => void;
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    () => new Promise<Response>((resolve) => { resolveFetch = resolve; }),
  );
  vi.stubGlobal('fetch', fetchMock);
  await setup();
  const textarea = screen.getByRole('textbox', { name: 'Text to translate from English' });
  await userEvent.type(textarea, 'run');
  await userEvent.click(screen.getByRole('button', { name: 'Translate' }));
  const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
  await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
  expect(signal.aborted).toBe(true);
  resolveFetch(new Response(JSON.stringify({ translation: 'laufen' }), { status: 200 }));
  await waitFor(() => expect(screen.getByText('Your translation appears here.')).toBeInTheDocument());
  expect(textarea).toHaveValue('');
  expect(screen.queryByText('laufen')).not.toBeInTheDocument();
});

test('clear removes an opened word breakdown', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ translation: 'Haus' }), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ units: [
      { word: 'Haus', lemma: 'Haus', translation: 'house', lemmaTranslation: 'house' },
    ] }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await setup();
  await userEvent.type(screen.getByRole('textbox', { name: 'Text to translate from English' }), 'house');
  await userEvent.click(screen.getByRole('button', { name: 'Translate' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Haus' }));
  expect(await screen.findByRole('dialog', { name: 'Haus: house' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
  expect(screen.queryByRole('dialog', { name: 'Haus: house' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Haus' })).not.toBeInTheDocument();
});

function panel(props: Partial<React.ComponentProps<typeof ChatSidePanel>> = {}) {
  return (
    <ChatSidePanel
      open
      messages={[]}
      level="A1"
      remaining={10}
      canSave
      isSaved={() => false}
      onSaveWord={vi.fn()}
      quota={{ remaining: 10, cap: 50, reason: null, resetsAt: '2026-11-02T00:00:00.000Z' }}
      onQuotaChange={vi.fn()}
      onQuotaRefresh={vi.fn().mockResolvedValue(undefined)}
      onAuthRequired={vi.fn()}
      onClose={vi.fn()}
      {...props}
    />
  );
}

test('on a wide screen the chat docks Tools beside the thread (non-modal) instead of dimming it', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 1100px)', addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
  const show = vi.fn(function (this: HTMLDialogElement) { this.setAttribute('open', ''); });
  Object.defineProperty(HTMLDialogElement.prototype, 'show', { configurable: true, value: show });
  const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
  const onClose = vi.fn();
  render(panel({ dock: true, onClose }));
  expect(show).toHaveBeenCalledOnce();
  expect(showModal).not.toHaveBeenCalled();
  const dialog = document.getElementById('chat-side-panel')!;
  expect(dialog).toHaveAttribute('data-docked');
  // A docked dialog gets no browser Escape handling, so it has to do it itself.
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledOnce();
  delete (HTMLDialogElement.prototype as { show?: () => void }).show;
});

test('below the dock width Tools is a modal sheet', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
  render(panel({ dock: true }));
  expect(showModal).toHaveBeenCalledOnce();
  expect(document.getElementById('chat-side-panel')).not.toHaveAttribute('data-docked');
});

test('Put in chat sends the English-to-target translation to the composer', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ translation: 'Guten Morgen' }), { status: 200 })));
  const onPutInChat = vi.fn();
  const onClose = vi.fn();
  render(panel({ onPutInChat, onClose }));
  await userEvent.click(screen.getByRole('tab', { name: 'Translate' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Text to translate from English' }), 'good morning');
  await userEvent.click(screen.getByRole('button', { name: 'Translate' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put in chat' }));
  expect(onPutInChat).toHaveBeenCalledWith('Guten Morgen');
  expect(onClose).toHaveBeenCalled();
});
