'use client';

import { activeLanguage } from '@/lib/languages';

import type { ChatStatus } from 'ai';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { Button } from '@/app/components/button';
import { GlossedText } from '@/app/components/glossed-text';
import { RichEditor } from '@/app/notes/rich-editor';
import { Pill } from '@/app/components/pill';
import { PersonaAvatar } from '@/app/components/persona-avatar';
import { notifyError } from '@/app/components/toaster';
import { TranslateButton, TranslationPanel } from '@/app/components/translation-panel';
import type { LangTutorUIMessage } from '@/lib/chat-types';
import type { Starter } from '@/lib/constants';
import { hasCorrectionCard } from '@/lib/correction-card';
import { lowercaseTargetText } from '@/lib/language-case';
import { isNoteWithinLimits, noteHtmlToPlainText, noteTextToHtml } from '@/lib/sanitize-note-html';
import type { NoteCategory } from '@/lib/types/db';
import type { ExplainKind } from '@/lib/explain';
import type { WordGloss } from '@/lib/gloss';
import { MISTAKE_TYPES } from '@/lib/mistake-types';
import type { PersonaProfile } from '@/lib/personas';
import type { CefrLevel } from '@/lib/prompts';
import { changedWordIndices } from '@/lib/text';
import type { Correction } from '@/lib/tutor';
import type { VocabSource } from '@/lib/types/db';

const MISTAKE_TYPE_LABELS: Record<(typeof MISTAKE_TYPES)[number], string> = {
  word_order: 'word order',
  case_declension: 'case',
  case_suffix: 'case suffix',
  gender_article: 'gender / article',
  vowel_harmony: 'vowel harmony',
  verb_conjugation: 'verb conjugation',
  auxiliary_verb: 'auxiliary verb',
  tense_aspect: 'tense / aspect',
  preposition: 'preposition',
  postposition: 'postposition',
  adjective_ending: 'adjective ending',
  possessive_suffix: 'possessive suffix',
  buffer_consonant: 'buffer consonant',
  plural_form: 'plural form',
  word_choice: 'word choice',
  other: 'grammar',
};

// Plain-language gloss for each mistake type's badge, since the label above
// is the linguistic term itself (e.g. "vowel harmony") and can't double as
// its own explanation for a learner who's never seen the term before.
const MISTAKE_TYPE_HINTS: Record<(typeof MISTAKE_TYPES)[number], string> = {
  word_order: "the words aren't in the usual order",
  case_declension: 'the word ending needs to match its grammatical role',
  case_suffix: 'the ending needs to match its grammatical role',
  gender_article: 'wrong gender or "the / a" word',
  vowel_harmony: "the word's vowels need to match its pattern",
  verb_conjugation: "the verb's ending doesn't match who's doing it",
  auxiliary_verb: 'wrong helper verb',
  tense_aspect: 'wrong tense',
  preposition: 'wrong small connecting word (like "in" or "on")',
  postposition: 'wrong small connecting word after the noun',
  adjective_ending: "the describing word's ending doesn't match",
  possessive_suffix: "wrong ending for showing something belongs to someone",
  buffer_consonant: 'a connecting sound is missing or extra between word parts',
  plural_form: 'wrong plural ending',
  word_choice: "not quite the right word for what you meant",
  other: 'a grammar slip',
};

// CEFR is the standard, but naming it "B1" with nothing else assumes the
// learner already knows the scale -- this is the plain-language anchor for
// the badge that names it.
const CEFR_LEVEL_NAMES: Record<CefrLevel, string> = {
  A1: 'beginner',
  A2: 'elementary',
  B1: 'intermediate',
  B2: 'upper-intermediate',
  C1: 'advanced',
};

export type ExplanationRequest = {
  kind: ExplainKind;
  messageId: string | null;
  text: string;
  original?: string;
};

function messageText(message: LangTutorUIMessage, separator = '\n'): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join(separator);
}

export function ChatWelcome({
  level,
  remaining,
  signedIn,
  starters,
  disabled,
  persona,
  onSend,
}: {
  level: CefrLevel;
  remaining: number | null;
  signedIn: boolean;
  starters: Starter[];
  disabled: boolean;
  persona: PersonaProfile;
  onSend: (text: string) => void;
}) {
  return (
    <main className="flex min-h-full flex-col justify-start gap-[26px] py-6 md:justify-center md:py-10">
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5">
          <PersonaAvatar persona={persona} size={48} />
          <div className="flex flex-col">
            <span className="font-display text-[22px] tracking-[0.04em]">{persona.name}</span>
            <span className="text-ink-3 font-mono text-[11px]">
              {[persona.age, persona.city].filter((value) => value != null).join(' · ')}
            </span>
          </div>
        </div>
        <span className="font-display text-ink-3 text-[13px] tracking-[0.12em] uppercase">
          level {level} ({CEFR_LEVEL_NAMES[level]})
          {remaining !== null && ` · ${remaining} ${signedIn ? 'messages left' : 'free messages'}`}
        </span>
        <h1 className="font-display text-[52px] leading-none font-black tracking-[0.02em]">
          {activeLanguage.chatWelcomeHeading.beforeAccent}<span className="text-accent">{activeLanguage.chatWelcomeHeading.accent}</span>{activeLanguage.chatWelcomeHeading.afterAccent}
        </h1>
        <p className="text-ink-2 max-w-[52ch] text-base leading-relaxed">
          Chat with {persona.name} in {activeLanguage.name}, however rough. Don&apos;t know a word? Just write it
          in English and you&apos;ll see how to say it in {activeLanguage.name}. Every reply comes with a
          translation, and a correction when something&apos;s off.
        </p>
      </div>

      <div className="flex flex-col gap-2.5">
        <span className="text-ink-3 font-mono text-[10px] tracking-[0.08em] uppercase">
          or start with
        </span>
        {starters.map(([target, en]) => (
          <button
            key={target}
            type="button"
            disabled={disabled}
            onClick={() => onSend(target)}
            className="border-line bg-panel hover:shadow-[3px_3px_0_var(--line)] flex cursor-pointer flex-col gap-[3px] rounded-[14px] border-2 px-4 py-3.5 text-left transition-transform hover:-translate-x-px hover:-translate-y-px"
          >
            <span className="text-ink text-[17px]">{target}</span>
            <span className="text-ink-3 font-mono text-[11px]">{en}</span>
          </button>
        ))}
      </div>
    </main>
  );
}

type ChatThreadProps = {
  messages: LangTutorUIMessage[];
  status: ChatStatus;
  error: Error | undefined;
  persona: PersonaProfile;
  openPanels: Readonly<Record<string, boolean>>;
  explanations: Readonly<Record<string, string>>;
  explaining: Readonly<Record<string, boolean>>;
  canSave: boolean;
  isSaved: (lemma: string) => boolean;
  onTogglePanel: (key: string) => void;
  onSaveWord: (entry: WordGloss[number], source: VocabSource, sourceText: string) => void;
  onSaveGrammarNote: (note: string, exampleSentence: string, category: string) => Promise<{ ok: boolean }>;
  noteCategories?: NoteCategory[];
  onExplain: (key: string, request: ExplanationRequest) => void;
};

export function ChatThread({
  messages,
  status,
  error,
  persona,
  openPanels,
  explanations,
  explaining,
  canSave,
  isSaved,
  onTogglePanel,
  onSaveWord,
  onSaveGrammarNote,
  noteCategories = [],
  onExplain,
}: ChatThreadProps) {
  const busy = status === 'submitted' || status === 'streaming';

  return (
    <main className="flex min-h-full flex-col gap-[34px] px-2 pt-[22px] pb-7">
      <p className="sr-only" role="status">
        {busy ? 'The tutor is replying.' : messages.length > 0 ? 'Reply complete.' : ''}
      </p>
      {messages.map((message, messageIndex) => {
        const text = messageText(message);
        const rateLimited = message.parts.find((part) => part.type === 'data-rateLimited')?.data;

        if (rateLimited) {
          return <p key={message.id} className="text-ink-3 text-sm" role="status">This message was not sent.</p>;
        }

        if (message.role === 'user') {
          return (
            <div key={message.id} className="flex justify-end">
              <div className="border-line bg-accent text-on-accent max-w-[82%] animate-[fade-from-right_180ms_ease-out] rounded-[18px_18px_5px_18px] border-2 px-4 py-[11px] text-[17px] leading-[1.45] break-words whitespace-pre-wrap shadow-[3px_3px_0_var(--line)]">
                {text}
              </div>
            </div>
          );
        }

        const replyGloss = message.parts.find((part) => part.type === 'data-gloss')?.data;
        const correctionPart = message.parts.find(
          (part): part is Extract<typeof part, { type: 'data-correction' }> =>
            part.type === 'data-correction',
        );
        const correction =
          correctionPart && hasCorrectionCard(correctionPart.data)
            ? correctionPart.data
            : undefined;
        const correctionFailed = message.parts.some(
          (part) => part.type === 'data-correctionCheck' && part.data.status === 'failed',
        );
        const dbIds = message.parts.find((part) => part.type === 'data-messageIds')?.data;
        const storedExplanations = message.parts.find(
          (part) => part.type === 'data-explanations',
        )?.data;
        const priorUserText = messageIndex > 0 ? messageText(messages[messageIndex - 1], ' ') : '';
        const replyKey = `${message.id}-reply`;
        const correctionKey = `${message.id}-corr`;
        const replyOpen = openPanels[replyKey] ?? false;
        const correctionOpen = openPanels[correctionKey] ?? false;
        const inFlight = busy && messageIndex === messages.length - 1;
        const textStreaming = message.parts.some(
          (part) => part.type === 'text' && part.state === 'streaming',
        );
        const checking =
          inFlight && !correctionPart && !correctionFailed && priorUserText.trim() !== '';
        const checkedClean =
          !!correctionPart &&
          !correctionPart.data.hasMistake &&
          !correctionPart.data.usedEnglish;

        return (
          <div key={message.id} className="flex max-w-[92%] animate-[fade-rise_180ms_ease-out] items-start gap-3">
            <PersonaAvatar persona={persona} size={32} className="mt-[3px]" />

            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-start sm:gap-3">
                  <div className="flex-1 text-[19px] leading-[1.6]">
                    <GlossedText
                      text={text}
                      words={replyGloss?.words}
                      canSave={canSave}
                      isSaved={isSaved}
                      onSave={(entry) => onSaveWord(entry, 'new_word', text)}
                    />
                    {textStreaming && (
                      <span className="bg-accent ml-[3px] inline-block h-[18px] w-[9px] animate-[blink_1s_step-end_infinite] align-[-3px]" />
                    )}
                  </div>
                  <div className="flex flex-none items-start gap-1.5">
                    {replyGloss ? (
                      <TranslateButton
                        open={replyOpen}
                        onToggle={() => onTogglePanel(replyKey)}
                        className="sm:mt-[5px]"
                      />
                    ) : (
                      inFlight && (
                        <TranslateButton
                          open={false}
                          pending
                          onToggle={() => {}}
                          className="sm:mt-[5px]"
                        />
                      )
                    )}
                  </div>
                </div>

                {replyGloss && (
                  <TranslationPanel
                    open={replyOpen}
                    translation={replyGloss.translation}
                    explanation={
                      explanations[replyKey] ?? storedExplanations?.reply ?? undefined
                    }
                    explaining={explaining[replyKey] ?? false}
                    onExplain={() =>
                      onExplain(replyKey, {
                        kind: 'reply',
                        messageId: dbIds?.assistant ?? null,
                        text,
                      })
                    }
                  />
                )}
              </div>

              {checking && (
                <span className="text-ink-3 animate-[fade-rise_240ms_ease-out] font-mono text-[10px] tracking-[0.06em]">
                  checking your {activeLanguage.name}…
                </span>
              )}
              {checkedClean && (
                <span className="text-ink-3 animate-[fade-rise_240ms_ease-out] font-mono text-[10px] tracking-[0.06em]">
                  ✓ no corrections
                </span>
              )}
              {correctionFailed && (
                <span className="font-mono text-[11px] text-red-600 dark:text-red-400">
                  Couldn&apos;t check your {activeLanguage.name} this time.
                </span>
              )}

              {correction?.correction && (
                <CorrectionCard
                  correction={correction}
                  priorUserText={priorUserText}
                  translationOpen={correctionOpen}
                  explanation={explanations[correctionKey] ?? storedExplanations?.correction ?? undefined}
                  explaining={explaining[correctionKey] ?? false}
                  canSave={canSave}
                  isSaved={isSaved}
                  onToggleTranslation={() => onTogglePanel(correctionKey)}
                  onSaveWord={onSaveWord}
                  onSaveGrammarNote={onSaveGrammarNote}
                  noteCategories={noteCategories}
                  onExplain={() => onExplain(correctionKey, {
                    kind: 'correction',
                    messageId: dbIds?.user ?? null,
                    text: correction.correction ?? '',
                    original: priorUserText,
                  })}
                />
              )}
            </div>
          </div>
        );
      })}

      {status === 'submitted' && (
        <div className="flex max-w-[92%] items-start gap-3">
          <PersonaAvatar persona={persona} size={32} className="mt-[3px]" />
          <div className="text-[19px] leading-[1.6]">
            <span className="bg-accent inline-block h-[18px] w-[9px] animate-[blink_1s_step-end_infinite] align-[-3px]" />
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="font-mono text-[12.5px] text-red-600 dark:text-red-400">
          Something went wrong. Please try again.
        </p>
      )}
    </main>
  );
}

function CorrectionCard({
  correction,
  priorUserText,
  translationOpen,
  explanation,
  explaining,
  canSave,
  isSaved,
  onToggleTranslation,
  onSaveWord,
  onSaveGrammarNote,
  noteCategories,
  onExplain,
}: {
  correction: Correction;
  priorUserText: string;
  translationOpen: boolean;
  explanation: string | undefined;
  explaining: boolean;
  canSave: boolean;
  isSaved: (lemma: string) => boolean;
  onToggleTranslation: () => void;
  onSaveWord: ChatThreadProps['onSaveWord'];
  onSaveGrammarNote: ChatThreadProps['onSaveGrammarNote'];
  noteCategories: NoteCategory[];
  onExplain: () => void;
}) {
  // Collapsed by default -- the summary line below already says enough to
  // not miss it, and opening every correction automatically was pushing the
  // composer off-screen on mobile after every single reply.
  const [open, setOpen] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(noteTextToHtml(correction.explanation ?? ''));
  const [categoryDraft, setCategoryDraft] = useState(correction.mistakeType ? MISTAKE_TYPE_LABELS[correction.mistakeType] : '');
  const [savingNote, setSavingNote] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  const [noteError, setNoteError] = useState(false);
  const canSaveNote = Boolean(noteHtmlToPlainText(noteDraft).trim()) && isNoteWithinLimits(noteDraft);
  async function saveNote() {
    if (savingNote || !canSaveNote) return;
    setSavingNote(true);
    let ok = false;
    try {
      ({ ok } = await onSaveGrammarNote(noteDraft, correction.correction ?? '', categoryDraft));
    } catch {
      // A rejected action is handled like an unsuccessful save.
    }
    setSavingNote(false);
    if (ok) {
      setNoteSaved(true);
      setEditingNote(false);
      setNoteError(false);
    } else {
      setNoteError(true);
      notifyError("Couldn't save this note. Please try again.", 'save-grammar-note');
    }
  }
  const corrected = correction.correction ?? '';
  const changed = changedWordIndices(priorUserText, corrected);
  const count = changed.size;
  const summary = count === 0
    ? '1 correction'
    : `${count} ${count === 1 ? 'word' : 'words'} ${correction.hasMistake ? 'fixed' : `in ${activeLanguage.name}`}`;

  return (
    <div className="border-line bg-panel relative animate-[fade-rise_240ms_ease-out] rounded-[14px] border-2 px-4 shadow-[3px_3px_0_var(--line)]">
      <span
        className={`border-line text-on-bright font-display absolute -top-[11px] left-3.5 rounded-md border-2 px-2 py-px text-[13px] tracking-[0.1em] uppercase ${
          correction.hasMistake ? 'bg-orange' : 'bg-yellow'
        }`}
      >
        {correction.hasMistake
          ? correction.mistakeType
            ? MISTAKE_TYPE_LABELS[correction.mistakeType]
            : 'grammar'
          : `in ${activeLanguage.name}`}
      </span>
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? 'Hide correction' : 'Show correction'}
        onClick={() => setOpen((current) => !current)}
        className="text-ink-3 hover:text-ink absolute top-0 right-0 z-10 flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-base"
      >
        <span aria-hidden="true" className={`inline-block transition-transform duration-[160ms] ease-out ${open ? '' : '-rotate-90'}`}>▾</span>
      </button>
      {!open && <div className="text-ink-2 flex min-h-11 animate-[fade-rise_160ms_ease-out] items-center pr-10 font-mono text-[11px]">{summary}</div>}
      <div className="gloss-panel" data-open={open} inert={!open}>
        <div className="pt-[18px] pb-3.5">
          {correction.hasMistake && (
            <p className="text-ink-3 mb-2 font-mono text-[11px] leading-[1.6]">
              Nice try — here&apos;s one thing to adjust:{' '}
              {correction.mistakeType && MISTAKE_TYPE_HINTS[correction.mistakeType]}
            </p>
          )}
          <div className="flex flex-col items-start gap-2 pr-8 sm:flex-row sm:items-start sm:gap-3">
            <GlossedText
              className="flex-1 text-[18px] leading-[1.6]"
              text={corrected}
              words={correction.correctionGloss ?? undefined}
              highlight={changed}
              canSave={canSave}
              isSaved={isSaved}
              onSave={(entry) => onSaveWord(entry, 'mistake', corrected)}
            />
            <div className="flex flex-none items-start gap-1.5">
              <TranslateButton
                open={translationOpen}
                onToggle={onToggleTranslation}
                className="sm:mt-[3px]"
              />
            </div>
          </div>

          <div className="mt-3">
            <TranslationPanel
              open={translationOpen}
              translation={correction.correctionTranslation ?? null}
              explanation={explanation}
              explaining={explaining}
              onExplain={onExplain}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-start gap-2">
            <p className="text-explain-ink min-w-[180px] flex-1 font-mono text-[12.5px] leading-[1.6]">
              {correction.explanation}
            </p>
            {canSave && correction.explanation && !editingNote && (
              noteSaved ? <span className="text-ink-3 font-mono text-[11px]">✓ saved as note</span>
                : <Pill hitArea onClick={() => setEditingNote(true)}>+ save as note</Pill>
            )}
          </div>
          {canSave && correction.explanation && editingNote && !noteSaved && (
            <div className="mt-2 flex flex-col gap-2">
              <RichEditor label="Grammar note" value={noteDraft} onChange={setNoteDraft} />
              <select aria-label="Category (optional)" value={noteCategories.find((category) =>
                lowercaseTargetText(category.name) === lowercaseTargetText(categoryDraft))?.name ?? categoryDraft}
                onChange={(event) => setCategoryDraft(event.target.value)}
                className="border-hair bg-panel text-ink focus:border-line w-full rounded-xl border-2 px-3 py-2 text-sm outline-none">
                <option value="">No category</option>
                {categoryDraft && !noteCategories.some((category) => lowercaseTargetText(category.name) === lowercaseTargetText(categoryDraft)) &&
                  <option value={categoryDraft}>{categoryDraft}</option>}
                {noteCategories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
              </select>
              {noteError && <span role="alert" className="text-ink-2 text-sm">Couldn&apos;t save this note. Please try again.</span>}
              <div className="flex gap-2">
                <Pill hitArea disabled={savingNote || !canSaveNote} onClick={() => void saveNote()}>{savingNote ? 'saving…' : 'Save'}</Pill>
                <Pill hitArea disabled={savingNote} onClick={() => { setEditingNote(false); setNoteError(false); }}>Cancel</Pill>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ChatComposer({
  input,
  busy,
  capped,
  hideInput = false,
  quotaNotice,
  onInputChange,
  onSend,
  onStop,
}: {
  input: string;
  busy: boolean;
  capped: boolean;
  /** Once the daily cap is hit, the notice becomes a full takeover card that
   * replaces the input row entirely, rather than sitting disabled above it. */
  hideInput?: boolean;
  quotaNotice: ReactNode;
  onInputChange: (value: string) => void;
  onSend: (text: string) => void;
  /** Lets the learner cancel a reply that's still being sent or streamed in,
   * instead of only being able to wait it out. Omit to keep Send's old
   * disabled-while-busy behavior (e.g. a harness with no abort wired up). */
  onStop?: () => void;
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSend(input);
      }}
      className="bg-paper sticky bottom-0 flex flex-col gap-3 pt-3 pb-6"
    >
      {quotaNotice}
      {!hideInput && (
        <>
          <div className="bg-line h-0.5 opacity-50" />
          <div className="flex items-center gap-2.5">
            <input
              value={input}
              onChange={(event) => onInputChange(event.currentTarget.value)}
              disabled={capped}
              aria-label={`Message in ${activeLanguage.name}`}
              placeholder={activeLanguage.composerPlaceholder}
              className="border-line bg-panel text-ink placeholder:text-ink-3 shadow-[3px_3px_0_var(--line)] focus:shadow-[2px_2px_0_var(--line)] min-w-0 flex-1 rounded-full border-2 px-[18px] py-3 text-base outline-none transition-shadow duration-150 disabled:opacity-60 disabled:shadow-none"
            />
            {busy && onStop ? (
              <Button
                type="button"
                variant="dark"
                onClick={onStop}
                aria-label="Stop reply"
                className="flex-none px-[22px] py-3 text-xl shadow-[3px_3px_0_var(--line)] transition-[transform,box-shadow,background-color,color] duration-120 ease-out hover:translate-x-px hover:translate-y-px hover:shadow-[2px_2px_0_var(--line)] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
              >
                ■
              </Button>
            ) : (
              <Button
                variant="dark"
                type="submit"
                disabled={busy || capped || !input.trim()}
                className="flex-none px-[22px] py-3 text-xl shadow-[3px_3px_0_var(--line)] transition-[transform,box-shadow,background-color,color] duration-120 ease-out hover:translate-x-px hover:translate-y-px hover:shadow-[2px_2px_0_var(--line)] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:shadow-none"
              >
                {activeLanguage.sendButtonLabel}
              </Button>
            )}
          </div>
        </>
      )}
    </form>
  );
}
