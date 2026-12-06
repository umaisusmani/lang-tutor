import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { ChatComposer, ChatThread, ChatWelcome } from '@/app/components/chat/chat-content';
import type { LangTutorUIMessage } from '@/lib/chat-types';
import { FALLBACK_PERSONA } from '@/lib/personas';

afterEach(cleanup);

test('a correction starts collapsed to its summary, and expands to the full explanation', () => {
  const messages: LangTutorUIMessage[] = [
    { id: 'user', role: 'user', parts: [{ type: 'text', text: 'Ich haben dog.' }] },
    {
      id: 'reply', role: 'assistant', parts: [
        { type: 'text', text: 'Du hast einen Hund!' },
        { type: 'data-correction', data: {
          hasMistake: true,
          usedEnglish: true,
          mistakeType: 'verb_conjugation',
          correction: 'Ich habe Hund.',
          correctionTranslation: 'I have a dog.',
          correctionGloss: null,
          explanation: 'Use habe with ich.',
        } },
      ],
    },
  ];
  render(
    <ChatThread
      messages={messages}
      status="ready"
      error={undefined}
      persona={FALLBACK_PERSONA}
      openPanels={{}}
      explanations={{}}
      explaining={{}}
      canSave={false}
      isSaved={() => false}
      onTogglePanel={vi.fn()}
      onSaveWord={vi.fn()}
      onSaveGrammarNote={vi.fn()}
      onExplain={vi.fn()}
    />,
  );

  // Collapsed by default: the summary is visible and the full panel (while
  // still in the DOM, per the always-mounted gloss-panel pattern) is inert.
  expect(screen.getByText('2 words fixed')).toBeInTheDocument();
  expect(screen.getByText('Use habe with ich.').closest('[inert]')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save as note' })).not.toBeInTheDocument();
  const show = screen.getByRole('button', { name: 'Show correction' });
  expect(show).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(show);

  expect(screen.getByText('Use habe with ich.').closest('[inert]')).toBeNull();
  // The header row keeps its summary when open, so the card never loses its label.
  expect(screen.getByText('2 words fixed')).toBeInTheDocument();
  expect(screen.getByText(/the verb's ending doesn't match who's doing it/)).toBeInTheDocument();
  expect(screen.getByText('Du').closest('div.flex-col')).toHaveClass('flex-col', 'sm:flex-row');
  expect(screen.getByText('habe').closest('div.flex-col')).toHaveClass('flex-col', 'sm:flex-row', 'pr-8');

  const hide = screen.getByRole('button', { name: 'Hide correction' });
  expect(hide).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(hide);
  expect(screen.getByText('2 words fixed')).toBeInTheDocument();
  expect(screen.getByText('Use habe with ich.').closest('[inert]')).toBeInTheDocument();
});

test('a mistake-free correction shows no acknowledgment or hint line', () => {
  const messages: LangTutorUIMessage[] = [
    { id: 'user', role: 'user', parts: [{ type: 'text', text: 'Ich have Zeit.' }] },
    { id: 'reply', role: 'assistant', parts: [
      { type: 'text', text: 'Du hast Zeit!' },
      { type: 'data-correction', data: {
        hasMistake: false, usedEnglish: true, mistakeType: null, correction: 'Ich habe Zeit.',
        correctionTranslation: null, correctionGloss: null,
        explanation: 'Use habe in German.',
      } },
    ] },
  ];
  render(<ChatThread messages={messages} status="ready" error={undefined} persona={FALLBACK_PERSONA}
    openPanels={{}} explanations={{}} explaining={{}} canSave isSaved={() => false}
    onTogglePanel={vi.fn()} onSaveWord={vi.fn()} onSaveGrammarNote={vi.fn()} onExplain={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Show correction' }));
  expect(screen.queryByText(/Nice try/)).not.toBeInTheDocument();
});

test('Save as note saves the explanation in one tap, filed under the mistake type', async () => {
  const save = vi.fn().mockResolvedValue({ ok: true });
  const messages: LangTutorUIMessage[] = [
    { id: 'user', role: 'user', parts: [{ type: 'text', text: 'Ich haben Hund.' }] },
    { id: 'reply', role: 'assistant', parts: [
      { type: 'text', text: 'Du hast einen Hund!' },
      { type: 'data-correction', data: {
        hasMistake: true, usedEnglish: false, mistakeType: 'verb_conjugation',
        correction: 'Ich habe Hund.', correctionTranslation: null,
        correctionGloss: null, explanation: 'Use habe with ich.',
      } },
    ] },
  ];
  render(<ChatThread messages={messages} status="ready" error={undefined} persona={FALLBACK_PERSONA}
    openPanels={{}} explanations={{}} explaining={{}} canSave isSaved={() => false}
    onTogglePanel={vi.fn()} onSaveWord={vi.fn()} onSaveGrammarNote={save} onExplain={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Show correction' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save as note' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith('Use habe with ich.', 'Ich habe Hund.', 'verb conjugation'));
  expect(screen.getByText('Saved as note')).toBeInTheDocument();
  // No editor opens in the thread; wording it differently happens on the Notes page.
  expect(screen.queryByRole('textbox', { name: 'Grammar note' })).not.toBeInTheDocument();
});

test('a failed note save keeps the button so the learner can try again', async () => {
  const save = vi.fn().mockResolvedValue({ ok: false });
  const messages: LangTutorUIMessage[] = [
    { id: 'user', role: 'user', parts: [{ type: 'text', text: 'Ich have Zeit.' }] },
    { id: 'reply', role: 'assistant', parts: [
      { type: 'text', text: 'Du hast Zeit!' },
      { type: 'data-correction', data: {
        hasMistake: false, usedEnglish: true, mistakeType: null, correction: 'Ich habe Zeit.',
        correctionTranslation: null, correctionGloss: null, explanation: 'Use habe in German.',
      } },
    ] },
  ];
  render(<ChatThread messages={messages} status="ready" error={undefined} persona={FALLBACK_PERSONA}
    openPanels={{}} explanations={{}} explaining={{}} canSave isSaved={() => false}
    onTogglePanel={vi.fn()} onSaveWord={vi.fn()} onSaveGrammarNote={save} onExplain={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Show correction' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save as note' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith('Use habe in German.', 'Ich habe Zeit.', ''));
  expect(screen.queryByText('Saved as note')).not.toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Save as note' })).toBeEnabled();
});

test('the correction sits under the learner\'s own message, not under the tutor\'s reply', () => {
  const messages: LangTutorUIMessage[] = [
    { id: 'user', role: 'user', parts: [{ type: 'text', text: 'Ich haben Hund.' }] },
    { id: 'reply', role: 'assistant', parts: [
      { type: 'text', text: 'Du hast einen Hund!' },
      { type: 'data-correction', data: {
        hasMistake: true, usedEnglish: false, mistakeType: 'verb_conjugation',
        correction: 'Ich habe Hund.', correctionTranslation: null, correctionGloss: null, explanation: 'Use habe with ich.',
      } },
    ] },
  ];
  render(<ChatThread messages={messages} status="ready" error={undefined} persona={FALLBACK_PERSONA}
    openPanels={{}} explanations={{}} explaining={{}} canSave isSaved={() => false}
    onTogglePanel={vi.fn()} onSaveWord={vi.fn()} onSaveGrammarNote={vi.fn()} onExplain={vi.fn()} />);
  const bubble = screen.getByText('Ich haben Hund.');
  const card = screen.getByRole('button', { name: 'Show correction' });
  const reply = screen.getByText('Du');
  expect(bubble.parentElement).toContainElement(card);
  expect(reply.closest('div.flex.max-w-\\[92\\%\\]')).not.toContainElement(card);
});

test('the welcome screen spells out the CEFR level in plain language', () => {
  render(
    <ChatWelcome
      level="B1"
      remaining={5}
      signedIn={false}
      starters={[]}
      disabled={false}
      persona={FALLBACK_PERSONA}
      onSend={vi.fn()}
    />,
  );
  expect(screen.getByText(/Level B1 \(intermediate\)/)).toBeInTheDocument();
});

test('composer shows Stop instead of Send while a reply is in flight, and calls onStop', () => {
  const onStop = vi.fn();
  const onSend = vi.fn();
  render(
    <ChatComposer
      input="hallo"
      busy
      capped={false}
      quotaNotice={null}
      onInputChange={vi.fn()}
      onSend={onSend}
      onStop={onStop}
    />,
  );
  const stop = screen.getByRole('button', { name: 'Stop reply' });
  fireEvent.click(stop);
  expect(onStop).toHaveBeenCalledTimes(1);
  expect(onSend).not.toHaveBeenCalled();
});
