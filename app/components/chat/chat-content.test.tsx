import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { ChatComposer, ChatThread, ChatWelcome } from '@/app/components/chat/chat-content';
import type { LangTutorUIMessage } from '@/lib/chat-types';
import { FALLBACK_PERSONA } from '@/lib/personas';

vi.mock('@/app/notes/rich-editor', () => import('@/app/notes/rich-editor.mock'));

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
  expect(screen.queryByRole('button', { name: '+ save as note' })).not.toBeInTheDocument();
  const show = screen.getByRole('button', { name: 'Show correction' });
  expect(show).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(show);

  expect(screen.getByText('Use habe with ich.').closest('[inert]')).toBeNull();
  expect(screen.queryByText('2 words fixed')).not.toBeInTheDocument();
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

test('edits a correction explanation before saving it as a note', async () => {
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
    noteCategories={[{ id: 'my-verbs', user_id: 'user', name: 'My verbs', created_at: '2026-01-01' }]}
    onTogglePanel={vi.fn()} onSaveWord={vi.fn()} onSaveGrammarNote={save} onExplain={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Show correction' }));
  fireEvent.click(screen.getByRole('button', { name: '+ save as note' }));
  const editor = screen.getByRole('textbox', { name: 'Grammar note' });
  expect(editor).toHaveTextContent('Use habe with ich.');
  const category = screen.getByRole('combobox', { name: 'Category (optional)' });
  expect(category).toHaveValue('verb conjugation');
  editor.innerHTML = 'Use <strong>habe</strong> for ich.';
  fireEvent.input(editor);
  fireEvent.change(category, { target: { value: 'My verbs' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith('Use <strong>habe</strong> for ich.', 'Ich habe Hund.', 'My verbs'));
  expect(screen.getByText('✓ saved as note')).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Grammar note' })).not.toBeInTheDocument();
});

test('English stand-in corrections start with an empty category', () => {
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
  fireEvent.click(screen.getByRole('button', { name: '+ save as note' }));
  expect(screen.getByRole('combobox', { name: 'Category (optional)' })).toHaveValue('');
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
  expect(screen.getByText(/level B1 \(intermediate\)/)).toBeInTheDocument();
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
