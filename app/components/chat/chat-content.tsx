'use client';

import { activeLanguage } from '@/lib/languages';

import type { ChatStatus } from 'ai';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { Button } from '@/app/components/button';
import { Icon } from '@/app/components/glyph';
import { GlossedText } from '@/app/components/glossed-text';
import { HelpTip } from '@/app/components/help-tip';
import { Chip } from '@/app/components/pill';
import { PersonaAvatar } from '@/app/components/persona-avatar';
import { notifyError } from '@/app/components/toaster';
import { TranslateButton, TranslationPanel } from '@/app/components/translation-panel';
import { retypeMatches, type AssertiveGate } from '@/lib/assertive';
import { MAX_CHAT_MESSAGE_CHARS } from '@/lib/chat-history';
import type { LangTutorUIMessage } from '@/lib/chat-types';
import type { Starter } from '@/lib/constants';
import { hasCorrectionCard } from '@/lib/correction-card';
import { noteTextToHtml } from '@/lib/sanitize-note-html';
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

/** What the tutor's reply carries about the learner's previous sentence. */
function correctionMeta(reply: LangTutorUIMessage) {
  const part = reply.parts.find(
    (candidate): candidate is Extract<typeof candidate, { type: 'data-correction' }> => candidate.type === 'data-correction',
  );
  return {
    part,
    correction: part && hasCorrectionCard(part.data) ? part.data : undefined,
    failed: reply.parts.some((candidate) => candidate.type === 'data-correctionCheck' && candidate.data.status === 'failed'),
    dbIds: reply.parts.find((candidate) => candidate.type === 'data-messageIds')?.data,
    storedExplanations: reply.parts.find((candidate) => candidate.type === 'data-explanations')?.data,
  };
}

/** The tutor's side of the thread is speech bubbles, tail towards the avatar. */
const TUTOR_BUBBLE = 'border-hair bg-panel rounded-[6px_20px_20px_20px] border px-4 py-2.5';

/** Everything the tutor says, or is about to say, sits beside their face. */
function TutorRow({ persona, className, children }: { persona: PersonaProfile; className?: string; children: ReactNode }) {
  return (
    <div className={`flex max-w-[92%] items-start gap-2.5 sm:gap-3 ${className ?? ''}`}>
      <PersonaAvatar persona={persona} size={44} />
      <div className="flex min-w-0 flex-col items-start gap-2">{children}</div>
    </div>
  );
}

function TypingBubble() {
  return (
    <div className={`${TUTOR_BUBBLE} text-xl leading-[1.6]`}>
      <span className="bg-accent inline-block h-[18px] w-[9px] animate-[blink_1s_step-end_infinite] align-[-3px]" />
    </div>
  );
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
  const heading = activeLanguage.chatWelcomeHeading;
  return (
    <main className="flex min-h-full flex-col justify-start gap-8 px-4 py-8 md:justify-center md:py-12">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span className="hover:animate-[wiggle_400ms_ease-in-out]"><PersonaAvatar persona={persona} size={48} /></span>
          <div className="flex flex-col">
            <span className="font-display text-ink text-2xl leading-none">{persona.name}</span>
            <span className="text-ink-2 text-sm">
              {[persona.age, persona.city].filter((value) => value != null).join(' · ')}
            </span>
          </div>
        </div>
        <span className="text-ink-2 text-sm">
          Level {level} ({CEFR_LEVEL_NAMES[level]})
          {remaining !== null && ` · ${remaining} ${signedIn ? 'messages left' : 'free messages'}`}
        </span>
        <h1 className="font-display text-ink text-6xl leading-[0.95] sm:text-7xl">
          {heading.beforeAccent}<span className="text-accent inline-block -rotate-2">{heading.accent}</span>{heading.afterAccent}
        </h1>
        <p className="text-ink-2 max-w-[52ch] text-lg">
          Chat with {persona.name} in {activeLanguage.name}, however rough. Don&apos;t know a word? Just write it
          in English and you&apos;ll see how to say it in {activeLanguage.name}. Every reply comes with a
          translation, and a correction when something&apos;s off.
        </p>
      </div>

      <div className="flex flex-col gap-2.5">
        <span className="text-ink-2 text-sm font-semibold">Or start with</span>
        {starters.map(([target, en], index) => (
          <button
            key={target}
            type="button"
            disabled={disabled}
            onClick={() => onSend(target)}
            style={{ '--pop-tilt': index % 2 === 0 ? '-0.4deg' : '0.4deg' } as React.CSSProperties}
            className="pop border-control bg-panel flex min-h-11 cursor-pointer flex-col gap-0.5 rounded-lg border px-4 py-3.5 text-left disabled:cursor-default disabled:opacity-50"
          >
            <span className="text-ink text-xl">{target}</span>
            <span className="text-ink-2 text-sm">{en}</span>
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
  onExplain: (key: string, request: ExplanationRequest) => void;
  /** Assertive mode: the turn whose reply is being held back, by the index of
   * the learner's message. */
  held?: { index: number; state: Exclude<AssertiveGate, 'open'> };
  /** What the learner typed to unlock a reply, keyed by the same index. */
  retypes?: Readonly<Record<number, string>>;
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
  onExplain,
  held,
  retypes = {},
}: ChatThreadProps) {
  const busy = status === 'submitted' || status === 'streaming';

  return (
    <main className="flex min-h-full flex-col gap-8 px-4 pt-6 pb-6">
      <p className="sr-only" role="status">
        {held?.state === 'retype'
          ? 'Type the corrected sentence to see the reply.'
          : busy ? 'The tutor is replying.' : messages.length > 0 ? 'Reply complete.' : ''}
      </p>
      {messages.map((message, messageIndex) => {
        const text = messageText(message);
        const rateLimited = message.parts.find((part) => part.type === 'data-rateLimited')?.data;

        if (rateLimited) {
          return <p key={message.id} className="text-ink-2 text-sm" role="status">This message was not sent.</p>;
        }

        if (message.role === 'user') {
          // The correction belongs to the learner's own sentence, so it sits
          // directly under it. It arrives on the tutor's reply (the next message),
          // so read it from there.
          const reply = messages[messageIndex + 1]?.role === 'assistant' ? messages[messageIndex + 1] : undefined;
          const meta = reply ? correctionMeta(reply) : undefined;
          const replyInFlight = busy && (reply ? messageIndex + 1 === messages.length - 1 : messageIndex === messages.length - 1);
          const checking = replyInFlight && !meta?.part && !meta?.failed && text.trim() !== '';
          const checkedClean = !!meta?.part && !meta.part.data.hasMistake && !meta.part.data.usedEnglish;
          const correctionKey = reply ? `${reply.id}-corr` : '';
          const correction = meta?.correction;
          const retype = retypes[messageIndex];
          return (
            <div key={message.id} className="flex flex-col items-end gap-2">
              <div className="bg-accent text-on-accent max-w-[82%] animate-[fade-from-right_180ms_ease-out] rounded-[20px_20px_6px_20px] px-4 py-2.5 text-lg leading-[1.45] break-words whitespace-pre-wrap">
                {text}
              </div>
              {checking && (
                <span className="text-ink-2 animate-[fade-rise_240ms_ease-out] text-sm">
                  Checking your {activeLanguage.name}…
                </span>
              )}
              {checkedClean && (
                <span className="text-ink-2 flex animate-[fade-rise_240ms_ease-out] items-center gap-1.5 text-sm">
                  <Icon name="check" size={16} /> No corrections
                </span>
              )}
              {meta?.failed && (
                <span className="text-accent-ink text-sm">
                  Couldn&apos;t check your {activeLanguage.name} this time.
                </span>
              )}
              {correction?.correction && reply && (
                <div className="w-full max-w-[34rem]">
                  <CorrectionCard
                    correction={correction}
                    // Open while the learner is copying it.
                    defaultOpen={held?.state === 'retype' && held.index === messageIndex}
                    priorUserText={messageText(message, ' ')}
                    translationOpen={openPanels[correctionKey] ?? false}
                    explanation={explanations[correctionKey] ?? meta?.storedExplanations?.correction ?? undefined}
                    explaining={explaining[correctionKey] ?? false}
                    canSave={canSave}
                    isSaved={isSaved}
                    onToggleTranslation={() => onTogglePanel(correctionKey)}
                    onSaveWord={onSaveWord}
                    onSaveGrammarNote={onSaveGrammarNote}
                    onExplain={() => onExplain(correctionKey, {
                      kind: 'correction',
                      messageId: meta?.dbIds?.user ?? null,
                      text: correction.correction ?? '',
                      original: messageText(message, ' '),
                    })}
                  />
                </div>
              )}
              {retype !== undefined && correction?.correction && (
                <div className="flex max-w-[82%] flex-col items-end gap-1 text-right">
                  <p className="text-ink text-lg break-words">{retype}</p>
                  {retypeMatches(retype, correction.correction, text) ? (
                    <span className="text-ink-2 flex items-center gap-1.5 text-sm">
                      <Icon name="check" size={16} /> That matches
                    </span>
                  ) : (
                    <span className="text-ink-2 text-sm">Not quite the same. Compare it with the correction.</span>
                  )}
                </div>
              )}
            </div>
          );
        }

        if (held && messageIndex === held.index + 1) {
          return (
            <TutorRow key={message.id} persona={persona}>
              {held.state === 'retype' ? (
                <p className="text-ink-2 border-control animate-[fade-rise_240ms_ease-out] rounded-[6px_20px_20px_20px] border border-dashed px-4 py-2.5 text-base">
                  {persona.name}&apos;s reply is waiting. Type the corrected sentence to see it.
                </p>
              ) : (
                <TypingBubble />
              )}
            </TutorRow>
          );
        }

        const replyGloss = message.parts.find((part) => part.type === 'data-gloss')?.data;
        const dbIds = message.parts.find((part) => part.type === 'data-messageIds')?.data;
        const storedExplanations = message.parts.find(
          (part) => part.type === 'data-explanations',
        )?.data;
        const replyKey = `${message.id}-reply`;
        const replyOpen = openPanels[replyKey] ?? false;
        const inFlight = busy && messageIndex === messages.length - 1;
        const textStreaming = message.parts.some(
          (part) => part.type === 'text' && part.state === 'streaming',
        );

        return (
          <TutorRow key={message.id} persona={persona} className="animate-[fade-rise_180ms_ease-out]">
            <div className={`${TUTOR_BUBBLE} flex max-w-full flex-col items-start gap-2 sm:flex-row sm:gap-3`}>
              <div className="min-w-0 text-xl leading-[1.6]">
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
              {(replyGloss || inFlight) && (
                <TranslateButton
                  open={Boolean(replyGloss) && replyOpen}
                  pending={!replyGloss}
                  onToggle={() => onTogglePanel(replyKey)}
                />
              )}
            </div>

            {replyGloss && (
              <div className="self-stretch">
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
              </div>
            )}
          </TutorRow>
        );
      })}

      {status === 'submitted' && (
        <TutorRow persona={persona}>
          <TypingBubble />
        </TutorRow>
      )}

      {error && (
        <p role="alert" className="text-accent-ink text-sm">
          Something went wrong. Please try again.
        </p>
      )}
    </main>
  );
}

function CorrectionCard({
  correction,
  defaultOpen = false,
  priorUserText,
  translationOpen,
  explanation,
  explaining,
  canSave,
  isSaved,
  onToggleTranslation,
  onSaveWord,
  onSaveGrammarNote,
  onExplain,
}: {
  correction: Correction;
  defaultOpen?: boolean;
  priorUserText: string;
  translationOpen: boolean;
  explanation: string | undefined;
  explaining: boolean;
  canSave: boolean;
  isSaved: (lemma: string) => boolean;
  onToggleTranslation: () => void;
  onSaveWord: ChatThreadProps['onSaveWord'];
  onSaveGrammarNote: ChatThreadProps['onSaveGrammarNote'];
  onExplain: () => void;
}) {
  // Collapsed by default -- the summary line below already says enough to
  // not miss it, and opening every correction automatically was pushing the
  // composer off-screen on mobile after every single reply.
  const [open, setOpen] = useState(defaultOpen);
  const [savingNote, setSavingNote] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  // One tap saves the explanation as a note, filed under the mistake type;
  // wording it differently is a job for the Notes page, not the thread.
  async function saveNote() {
    if (savingNote || !correction.explanation) return;
    setSavingNote(true);
    let ok = false;
    try {
      const category = correction.mistakeType ? MISTAKE_TYPE_LABELS[correction.mistakeType] : '';
      ({ ok } = await onSaveGrammarNote(noteTextToHtml(correction.explanation), correction.correction ?? '', category));
    } catch {
      // A rejected action is handled like an unsuccessful save.
    }
    setSavingNote(false);
    if (ok) setNoteSaved(true);
    else notifyError("Couldn't save this note. Please try again.", 'save-grammar-note');
  }
  const corrected = correction.correction ?? '';
  const changed = changedWordIndices(priorUserText, corrected);
  const count = changed.size;
  const summary = count === 0
    ? '1 correction'
    : `${count} ${count === 1 ? 'word' : 'words'} ${correction.hasMistake ? 'fixed' : `in ${activeLanguage.name}`}`;

  return (
    <div className="border-hair bg-panel animate-[fade-rise_240ms_ease-out] rounded-lg border">
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? 'Hide correction' : 'Show correction'}
        onClick={() => setOpen((current) => !current)}
        className="hover:bg-soft flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-4 text-left transition-colors"
      >
        <Icon name="check" size={18} className="text-ink-2 flex-none" />
        <span className="text-ink text-sm font-semibold">{summary}</span>
        <Chip tone={correction.hasMistake ? 'neutral' : 'mark'}>
          {correction.hasMistake
            ? correction.mistakeType
              ? MISTAKE_TYPE_LABELS[correction.mistakeType]
              : 'grammar'
            : `in ${activeLanguage.name}`}
        </Chip>
        <Icon name="down" size={18} className={`text-ink-2 ml-auto flex-none transition-transform duration-[160ms] ease-out ${open ? '' : '-rotate-90'}`} />
      </button>
      <div className="gloss-panel" data-open={open} inert={!open}>
       <div>
        <div className="px-4 pt-1 pb-4">
          {correction.hasMistake && (
            <p className="text-ink-2 mb-2 text-sm">
              Nice try — here&apos;s one thing to adjust:{' '}
              {correction.mistakeType && MISTAKE_TYPE_HINTS[correction.mistakeType]}
            </p>
          )}
          <div className="flex flex-col items-start gap-2 pr-8 sm:flex-row sm:items-start sm:gap-3">
            <GlossedText
              className="flex-1 text-xl leading-[1.6]"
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
            <p className="text-explain-ink min-w-[180px] flex-1 text-base">
              {correction.explanation}
            </p>
            {canSave && correction.explanation && (
              noteSaved ? <span role="status" className="text-ink-2 flex min-h-11 items-center gap-1.5 text-sm"><Icon name="check" size={16} /> Saved as note</span>
                : (
                  <Button type="button" variant="secondary" size="sm" disabled={savingNote} onClick={() => void saveNote()} className="min-h-11 gap-1.5">
                    <Icon name="notes" size={16} /> {savingNote ? 'Saving…' : 'Save as note'}
                  </Button>
                )
            )}
          </div>
        </div>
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
  remaining = null,
  messageCap = 0,
  signedIn = false,
  assertive = false,
  onAssertiveChange,
  retyping = false,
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
  /** Messages left today; shown quietly under the input, not in the header. */
  remaining?: number | null;
  messageCap?: number;
  signedIn?: boolean;
  assertive?: boolean;
  /** Omit to leave the assertive-mode switch out. */
  onAssertiveChange?: (next: boolean) => void;
  /** The next send is the learner's attempt at a correction, not a message. */
  retyping?: boolean;
  onInputChange: (value: string) => void;
  onSend: (text: string) => void;
  /** Lets the learner cancel a reply that's still being sent or streamed in,
   * instead of only being able to wait it out. Omit to keep Send's old
   * disabled-while-busy behavior (e.g. a harness with no abort wired up). */
  onStop?: () => void;
}) {
  const stopping = busy && Boolean(onStop);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSend(input);
      }}
      className="bg-paper sticky bottom-0 flex flex-col gap-2 px-4 pt-2 pb-3 sm:pb-5"
    >
      {quotaNotice}
      {!hideInput && (
        <>
          <div className="border-control bg-panel focus-within:border-ink focus-within:ring-mark flex items-center gap-2 rounded-xl border py-1.5 pr-1.5 pl-4 transition-colors focus-within:ring-3 has-[input:disabled]:opacity-60">
            <input
              value={input}
              onChange={(event) => onInputChange(event.currentTarget.value)}
              disabled={capped}
              maxLength={MAX_CHAT_MESSAGE_CHARS}
              aria-label={retyping ? 'Type the corrected sentence' : `Message in ${activeLanguage.name}`}
              placeholder={retyping ? 'Type the corrected sentence' : activeLanguage.composerPlaceholder}
              className="text-ink placeholder:text-ink-3 min-h-9 min-w-0 flex-1 bg-transparent text-lg outline-none"
            />
            {/* Send and Stop are the same 44px square in the same place, so the
                row never changes size mid-reply. */}
            {stopping ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop reply"
                className="bg-ink text-paper hover:bg-accent hover:text-on-accent flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-lg transition-colors"
              >
                <span aria-hidden="true" className="h-3.5 w-3.5 rounded-[2px] bg-current" />
              </button>
            ) : (
              <button
                type="submit"
                aria-label={activeLanguage.sendButtonLabel}
                disabled={busy || capped || !input.trim()}
                className="bg-yellow text-on-bright hover:bg-yellow-hover flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-lg transition-colors disabled:cursor-default disabled:opacity-40"
              >
                <Icon name="send" size={20} />
              </button>
            )}
          </div>
          <div className="text-ink-2 flex flex-wrap items-center justify-between gap-x-3 px-0.5 text-sm">
            {onAssertiveChange && (
              <div className="flex items-center gap-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={assertive}
                    onClick={() => onAssertiveChange(!assertive)}
                    className="hover:text-ink flex min-h-11 cursor-pointer items-center gap-2 font-semibold"
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-9 flex-none items-center rounded-full border p-0.5 transition-colors ${assertive ? 'bg-accent border-accent justify-end' : 'border-control bg-panel justify-start'}`}
                    >
                      <span className={`h-3.5 w-3.5 rounded-full ${assertive ? 'bg-on-accent' : 'bg-ink-3'}`} />
                    </span>
                    Assertive mode
                  </button>
                <HelpTip label="What is assertive mode?">
                  If your message has a mistake, the reply stays hidden until you type the corrected sentence once.
                  One try is enough, and it doesn&apos;t use up a message.
                </HelpTip>
              </div>
            )}
            <span className="hidden sm:inline">Tap any word in a reply to translate or save it.</span>
            {remaining !== null && messageCap > 0 && (
              <span className="ml-auto">
                {remaining} of {messageCap} {signedIn ? 'messages left today' : 'free messages left'}
              </span>
            )}
          </div>
        </>
      )}
    </form>
  );
}
