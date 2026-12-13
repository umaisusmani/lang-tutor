import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { LangTutorUIMessage } from '@/lib/chat-types';
import type { QuotaStatus } from '@/lib/quota';
import { FALLBACK_PERSONA } from '@/lib/personas';

const sendMessage = vi.hoisted(() => vi.fn());
const outcome = vi.hoisted(() => ({ hasMistake: true }));

// Stands in for the stream: each send appends the turn with its verdict.
vi.mock('@ai-sdk/react', () => ({
  useChat: () => {
    const [messages, setMessages] = useState<LangTutorUIMessage[]>([]);
    return {
      messages,
      status: 'ready',
      error: undefined,
      stop: vi.fn(),
      sendMessage: ({ text }: { text: string }) => {
        sendMessage(text);
        setMessages((current) => [
          ...current,
          { id: `u${current.length}`, role: 'user', parts: [{ type: 'text', text }] },
          { id: `a${current.length}`, role: 'assistant', parts: [
            { type: 'text', text: 'Dann essen wir etwas!' },
            { type: 'data-correction', data: {
              hasMistake: outcome.hasMistake,
              usedEnglish: false,
              mistakeType: outcome.hasMistake ? 'verb_conjugation' : null,
              correction: outcome.hasMistake ? 'Ich habe Hunger.' : null,
              correctionTranslation: null,
              correctionGloss: null,
              explanation: outcome.hasMistake ? 'Use habe with ich.' : null,
            } },
          ] },
        ]);
      },
    };
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/app/auth/actions', () => ({ saveLevel: vi.fn() }));
vi.mock('@/app/vocab/actions', () => ({ createNoteCategoryAction: vi.fn(), saveGrammarNoteAction: vi.fn(), saveVocabAction: vi.fn() }));
vi.mock('@/app/components/site-header', () => ({ SiteHeader: () => null, BottomNav: () => null }));
vi.mock('@/app/components/chat-bar', () => ({ ChatBar: () => null }));
vi.mock('@/app/components/tools-launcher', () => ({ ToolsLauncher: () => null }));
vi.mock('@/app/components/install-banner', () => ({ InstallBanner: () => null }));
vi.mock('@/app/components/confirm-modal', () => ({ useConfirm: () => vi.fn() }));
vi.mock('@/app/hooks/use-theme', () => ({ useTheme: () => ({ theme: null, setTheme: vi.fn() }) }));
vi.mock('@/app/hooks/use-quota', () => ({
  useQuota: (initial: QuotaStatus) => ({ quota: initial, accept: vi.fn(), refresh: vi.fn() }),
}));

import Chat from '@/app/chat';

beforeEach(() => { sendMessage.mockReset(); outcome.hasMistake = true; });
afterEach(() => { cleanup(); document.cookie = 'assertive_mode=; max-age=0; path=/'; });

function renderChat(initialAssertive: boolean) {
  render(
    <Chat
      initialLevel="A2"
      initialAssertive={initialAssertive}
      userEmail={null}
      userName={null}
      initialQuota={{ remaining: 5, cap: 10, reason: null } as QuotaStatus}
      messageCap={10}
      dueCount={0}
      initialMessages={[]}
      initialSavedLemmas={[]}
      starters={[]}
      initialConversationId={null}
      conversations={[]}
      persona={FALLBACK_PERSONA}
    />,
  );
}

async function say(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(screen.getByRole('textbox'), `${text}{Enter}`);
}

test('a mistake hides the reply until one retype, which is not sent to the tutor', async () => {
  const user = userEvent.setup();
  renderChat(true);
  await say(user, 'Ich haben Hunger.');

  expect(screen.queryByText(/Dann essen/)).not.toBeInTheDocument();
  expect(screen.getByText(/reply is waiting/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Hide correction' })).toBeInTheDocument();
  expect(screen.getByRole('textbox')).toHaveAccessibleName('Type the corrected sentence');

  await say(user, 'ich habe hunger');

  expect(screen.getByText('Dann')).toBeInTheDocument();
  expect(screen.getByText('That matches')).toBeInTheDocument();
  expect(screen.queryByText(/reply is waiting/)).not.toBeInTheDocument();
  expect(sendMessage).toHaveBeenCalledTimes(1);

  await say(user, 'Und du?');
  expect(sendMessage).toHaveBeenCalledTimes(2);
});

test('a wrong retype still reveals the reply and says it differs', async () => {
  const user = userEvent.setup();
  renderChat(true);
  await say(user, 'Ich haben Hunger.');
  await say(user, 'Ich hat Hunger.');

  expect(screen.getByText('Dann')).toBeInTheDocument();
  expect(screen.getByText(/Not quite the same/)).toBeInTheDocument();
});

test('with the mode off the reply shows straight away', async () => {
  const user = userEvent.setup();
  renderChat(false);
  await say(user, 'Ich haben Hunger.');
  expect(screen.getByText('Dann')).toBeInTheDocument();
  expect(screen.queryByText(/reply is waiting/)).not.toBeInTheDocument();
});

test('a clean message is not held', async () => {
  outcome.hasMistake = false;
  const user = userEvent.setup();
  renderChat(true);
  await say(user, 'Ich habe Hunger.');
  expect(screen.getByText('Dann')).toBeInTheDocument();
});

test('the switch is remembered, and turning it off releases a held reply', async () => {
  const user = userEvent.setup();
  renderChat(false);
  const toggle = screen.getByRole('switch', { name: 'Assertive mode' });
  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(document.cookie).toContain('assertive_mode=1');

  await say(user, 'Ich haben Hunger.');
  expect(screen.getByText(/reply is waiting/)).toBeInTheDocument();

  await user.click(toggle);
  expect(screen.getByText('Dann')).toBeInTheDocument();
  await user.click(toggle);
  expect(screen.queryByText(/reply is waiting/)).not.toBeInTheDocument();
});
