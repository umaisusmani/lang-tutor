'use client';

import { activeLanguage, translatorDirections } from '@/lib/languages';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { Button } from '@/app/components/button';
import { Pill } from '@/app/components/pill';
import { InlineMarkdown } from '@/app/components/chat/inline-markdown';
import { QuotaBanner } from '@/app/components/quota-banner';
import { TranslationWords } from '@/app/components/chat/translation-words';
import { TranslatableResult } from '@/app/components/chat/translatable-result';
import { isQuotaStatus, quotaFromResponse, type QuotaStatus } from '@/lib/quota';
import type { LangTutorUIMessage } from '@/lib/chat-types';
import { Icon } from '@/app/components/glyph';
import { tidyAnswer } from '@/lib/ask-text';
import type { WordGloss } from '@/lib/gloss';
import type { CefrLevel } from '@/lib/prompts';
import type { VocabSource } from '@/lib/types/db';
import type { TranslationDirection } from '@/lib/translator';

type ToolView = 'ask' | 'translate';
const toolViews: ToolView[] = ['ask', 'translate'];
const toolViewLabels: Record<ToolView, string> = { ask: 'Ask', translate: 'Translate' };

// Wide enough to keep the thread readable beside a 420px column.
const DOCK_QUERY = '(min-width: 1100px)';
function subscribeDock(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(DOCK_QUERY);
  query.addEventListener?.('change', onChange);
  return () => query.removeEventListener?.('change', onChange);
}
function readDock() {
  return typeof window.matchMedia === 'function' && window.matchMedia(DOCK_QUERY).matches;
}
type PanelTurn = { role: 'user' | 'assistant'; content: string };

const PANEL_STORAGE_KEY = 'starvogel-panel-turns';
const MAX_STORED_TURNS = 10;

function loadStoredTurns(): PanelTurn[] {
  try {
    const raw = sessionStorage.getItem(PANEL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(-MAX_STORED_TURNS);
  } catch {
    return [];
  }
}

function storeTurns(turns: PanelTurn[]): void {
  try { sessionStorage.setItem(PANEL_STORAGE_KEY, JSON.stringify(turns.slice(-MAX_STORED_TURNS))); } catch {}
}

function messageText(message: LangTutorUIMessage): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
    .trim();
}

export function ChatSidePanel({
  open,
  openOnView,
  messages = [],
  level,
  remaining,
  canSave,
  isSaved,
  onSaveWord,
  quota,
  onQuotaChange,
  onQuotaRefresh,
  onAuthRequired,
  onClose,
  onPutInChat,
  dock = false,
}: {
  /** Drop a translated phrase into the chat composer. */
  onPutInChat?: (text: string) => void;
  /** Sit beside the thread (instead of over it) when the screen is wide enough. */
  dock?: boolean;
  open: boolean;
  /** Which tab to land on the moment the panel opens; left alone (the panel
   * keeps whatever tab was last active) when omitted. */
  openOnView?: ToolView;
  messages?: LangTutorUIMessage[];
  level: CefrLevel;
  remaining: number | null;
  canSave: boolean;
  isSaved: (lemma: string) => boolean;
  onSaveWord: (entry: WordGloss[number], source: VocabSource, sourceText: string) => void;
  quota: QuotaStatus;
  onQuotaChange: (quota: QuotaStatus) => void;
  onQuotaRefresh: () => Promise<void>;
  onAuthRequired: () => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<ToolView>('ask');
  // Adjusted during render rather than in an effect (React's recommended
  // pattern for state that depends on a prop change): `wasOpen` lets us tell
  // "just opened" from "still open while re-rendering for other reasons",
  // so re-rendering for, say, a streaming answer doesn't keep snapping the
  // tab back to `openOnView`.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && openOnView) setView(openOnView);
  }
  const [draft, setDraft] = useState('');
  const [turns, setTurnsRaw] = useState<PanelTurn[]>(loadStoredTurns);
  const setTurns: typeof setTurnsRaw = (updater) => {
    setTurnsRaw((current) => {
      const next = typeof updater === 'function' ? updater(current) : updater;
      storeTurns(next);
      return next;
    });
  };
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [translationDirection, setTranslationDirection] = useState<TranslationDirection>(translatorDirections.englishToTarget);
  const [translationDraft, setTranslationDraft] = useState('');
  const [translationResult, setTranslationResult] = useState('');
  const [translationEntry, setTranslationEntry] = useState<WordGloss[number] | null>(null);
  const [translationError, setTranslationError] = useState('');
  const [translationRemaining, setTranslationRemaining] = useState<number | null>(null);
  const [translating, setTranslating] = useState(false);
  const translationRequestRef = useRef<AbortController | null>(null);
  const translationTextareaRef = useRef<HTMLTextAreaElement>(null);
  const targetSide = translationDirection === translatorDirections.targetToEnglish ? translationDraft.trim() : translationResult;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const blocked = quota.reason !== null || remaining === 0;
  const transcriptRef = useRef<HTMLDivElement>(null);

  const wide = useSyncExternalStore(subscribeDock, readDock, () => false);
  const docked = dock && wide;
  const shownAs = useRef<'modal' | 'docked' | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const want = docked ? 'docked' : 'modal';
    if (open) {
      dialog.removeAttribute('data-closing');
      // Crossing the dock breakpoint while open: re-show in the other mode.
      if (dialog.open && shownAs.current !== want) dialog.close();
      if (!dialog.open) {
        if (docked) dialog.show();
        else dialog.showModal();
        shownAs.current = want;
      }
      return;
    }
    if (!dialog.open) return;
    shownAs.current = null;
    if (docked || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dialog.close();
      return;
    }
    dialog.dataset.closing = 'true';
    const timer = window.setTimeout(() => {
      dialog.close();
      dialog.removeAttribute('data-closing');
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, docked]);

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight });
  }, [turns, sending, view]);

  function changeView(next: ToolView) {
    setView(next);
  }

  function changeDraft(value: string) {
    setDraft(value);
  }

  function cancelTranslation() {
    translationRequestRef.current?.abort();
    translationRequestRef.current = null;
    setTranslating(false);
  }

  function swapTranslationDirection() {
    cancelTranslation();
    setTranslationDirection((current) => current === translatorDirections.targetToEnglish ? translatorDirections.englishToTarget : translatorDirections.targetToEnglish);
    setTranslationResult('');
    setTranslationEntry(null);
    setTranslationError('');
  }

  function clearTranslation() {
    cancelTranslation();
    setTranslationDraft('');
    setTranslationResult('');
    setTranslationEntry(null);
    setTranslationError('');
    translationTextareaRef.current?.focus();
  }

  async function translate() {
    const text = translationDraft.trim();
    if (!text || translating) return;
    const controller = new AbortController();
    translationRequestRef.current = controller;
    setTranslating(true);
    setTranslationResult('');
    setTranslationEntry(null);
    setTranslationError('');

    try {
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, direction: translationDirection }),
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => null);
      if (translationRequestRef.current !== controller) return;
      if (typeof payload?.remaining === 'number') setTranslationRemaining(payload.remaining);
      if (response.status === 401) {
        onAuthRequired();
        return;
      }
      if (!response.ok || typeof payload?.translation !== 'string') {
        setTranslationError(payload?.error ?? 'Translation is unavailable right now.');
        return;
      }
      setTranslationResult(payload.translation);
      setTranslationEntry(payload.entry ?? null);
    } catch {
      if (translationRequestRef.current === controller) {
        setTranslationError('Could not connect. Please try again.');
      }
    } finally {
      if (translationRequestRef.current === controller) {
        translationRequestRef.current = null;
        setTranslating(false);
      }
    }
  }

  async function ask(question = draft) {
    const text = question.trim();
    if (!text || sending || blocked) return;

    setError('');
    changeDraft('');
    setSending(true);
    changeView('ask');
    setTurns((current) => [...current, { role: 'user', content: text }, { role: 'assistant', content: '' }]);

    try {
      const response = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: text,
          level,
          chatContext: messages.slice(-6).map((message) => ({
            role: message.role,
            content: messageText(message),
          })),
          panelContext: turns.slice(-4),
        }),
      });

      if (!response.ok || !response.body) {
        if (response.status === 401) {
          setTurns((current) => current.slice(0, -2));
          changeDraft(text);
          onAuthRequired();
          return;
        }
        const payload = await response.json().catch(() => null);
        if (isQuotaStatus(payload?.quota)) onQuotaChange(payload.quota);
        setError(payload?.error ?? "Couldn't get an answer. Please try again in a moment.");
        setTurns((current) => current.slice(0, -2));
        changeDraft(text);
        return;
      }

      const updatedQuota = quotaFromResponse(response);
      if (updatedQuota) onQuotaChange(updatedQuota);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let answer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        setTurns((current) => {
          const next = [...current];
          const last = next.at(-1);
          if (last?.role === 'assistant') last.content = answer;
          return next;
        });
      }
      answer = tidyAnswer(answer + decoder.decode());
      if (!answer.trim()) setError("The answer came back empty. Try asking another way.");
      setTurns((current) => {
        const next = [...current];
        const last = next.at(-1);
        if (last?.role === 'assistant') last.content = answer;
        return next;
      });
    } catch {
      setTurns((current) => {
        const next = [...current];
        const last = next.at(-1);
        if (last?.role === 'assistant' && !last.content) {
          last.content = "Couldn't connect. Please try again.";
        }
        return next;
      });
    } finally {
      setSending(false);
      void onQuotaRefresh();
    }
  }

  return (
      <dialog
        ref={dialogRef}
        id="chat-side-panel"
        aria-label={`${activeLanguage.name} learning tools`}
        data-docked={docked || undefined}
        onCancel={(event) => { event.preventDefault(); onClose(); }}
        // A docked (non-modal) dialog doesn't get the browser's Escape handling.
        onKeyDown={(event) => { if (docked && event.key === 'Escape') { event.preventDefault(); onClose(); } }}
        onClick={(event) => { if (!docked && event.target === event.currentTarget) onClose(); }}
        className="border-hair bg-panel text-ink fixed inset-x-0 top-auto bottom-0 m-0 h-[72dvh] max-h-[72dvh] w-full max-w-none rounded-t-xl border-t p-0 sm:inset-y-0 sm:right-0 sm:left-auto sm:h-dvh sm:max-h-dvh sm:w-[min(90vw,440px)] sm:rounded-none sm:border-t-0 sm:border-l backdrop:bg-black/40"
      >
        <div className="flex h-full min-h-0 flex-col">
        <div className="border-hair flex items-center gap-3 border-b px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-ink text-2xl leading-none">Learning tools</h2>
            <p className="text-ink-2 mt-1 text-sm">Separate from your chat</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close learning panel"
            className="text-ink-2 hover:bg-yellow hover:text-on-bright flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-md transition-colors"
          >
            <Icon name="x" size={20} />
          </button>
        </div>

        <div className="border-hair border-b p-2">
          <div role="tablist" aria-label="Learning tools" className="flex gap-1">
            {toolViews.map((tab) => (
              <button
                key={tab}
                id={`tools-tab-${tab}`}
                type="button"
                role="tab"
                aria-selected={view === tab}
                tabIndex={view === tab ? 0 : -1}
                onKeyDown={(event) => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const index = toolViews.indexOf(tab);
                  const next = event.key === 'Home' ? toolViews[0]
                    : event.key === 'End' ? toolViews.at(-1)!
                      : toolViews[(index + (event.key === 'ArrowRight' ? 1 : -1) + toolViews.length) % toolViews.length];
                  setView(next);
                  document.getElementById(`tools-tab-${next}`)?.focus();
                }}
                aria-controls={`tools-view-${tab}`}
                onClick={() => changeView(tab)}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3.5 text-base transition-colors ${
                  view === tab ? 'bg-yellow text-on-bright font-bold' : 'text-ink-2 hover:bg-soft font-medium'
                }`}
              >
                <Icon name={tab === 'ask' ? 'ask' : 'translate'} size={18} />
                {toolViewLabels[tab]}
              </button>
            ))}
          </div>
        </div>

        {view === 'ask' ? (
          <section
            id="tools-view-ask"
            role="tabpanel"
            aria-labelledby="tools-tab-ask"
            className="flex min-h-0 flex-1 flex-col"
          >
            <div ref={transcriptRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
              {turns.length === 0 ? (
                <div className="my-auto flex flex-col gap-4">
                  <div>
                    <p className="font-display text-ink text-2xl">
                      Ask about {activeLanguage.name}
                    </p>
                    <p className="text-ink-2 mt-1 text-sm leading-relaxed">
                      Ask a question or paste a {activeLanguage.name} sentence for a quick translation and grammar note.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    {activeLanguage.askExamples.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => changeDraft(example)}
                        className="border-hair text-ink-2 hover:border-hair hover:bg-soft min-h-11 rounded-lg border px-3 py-2.5 text-left text-xs leading-relaxed"
                      >
                        {example}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                turns.map((turn, index) => (
                  <div
                    key={`${index}-${turn.role}`}
                    className={`max-w-[92%] rounded-xl px-3 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                      turn.role === 'user'
                        ? 'border-hair bg-yellow text-on-bright self-end border'
                        : 'border-hair bg-panel text-ink self-start border'
                    }`}
                  >
                    {turn.role === 'user' || !turn.content
                      ? turn.content || (sending && index === turns.length - 1 ? 'Thinking…' : '')
                      : <InlineMarkdown text={turn.content} />}
                  </div>
                ))
              )}
              {error && <p role="alert" className="text-ink text-sm">{error}</p>}
            </div>

            <p className="sr-only" role="status">{sending ? 'Asking…' : turns.length > 0 ? 'Answer ready.' : ''}</p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void ask();
              }}
              className="border-hair flex flex-col gap-2 border-t p-3"
            >
              <QuotaBanner quota={quota} signedIn={canSave} onRetry={() => void onQuotaRefresh()} compact />
              <textarea
                value={draft}
                onChange={(event) => changeDraft(event.target.value.slice(0, 500))}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void ask();
                  }
                }}
                maxLength={500}
                rows={2}
                aria-label={`Ask a ${activeLanguage.name} question`}
                placeholder="Ask or paste a sentence…"
                className="border-hair bg-panel text-ink placeholder:text-ink-3 focus:border-ink focus:ring-3 focus:ring-mark resize-none rounded-md border px-3 py-2.5 text-sm outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-3 text-xs">
                  {blocked ? 'Messages paused' : `${level} · ${remaining ?? '—'} left`}
                </span>
                <Button
                  variant="dark"
                  type="submit"
                  disabled={!draft.trim() || sending || blocked}
                >
                  {sending ? 'Asking…' : 'Ask'}
                </Button>
              </div>
            </form>
          </section>
        ) : (
          <section
            id="tools-view-translate"
            role="tabpanel"
            aria-labelledby="tools-tab-translate"
            className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4"
          >
            <div className="my-auto flex flex-col gap-5">
              <div>
                <h3 className="font-display text-ink text-2xl">Translate</h3>
                <p className="text-ink-2 mt-1 text-sm">A word or short sentence, either way.</p>
              </div>

              <div className="border-hair bg-panel flex items-center justify-between gap-2 rounded-lg border p-2">
                <span className="flex flex-1 flex-col items-center">
                  <span className="text-ink-2 text-xs">From</span>
                  <span className="text-ink text-sm font-semibold">
                    {translationDirection === translatorDirections.targetToEnglish ? activeLanguage.name : 'English'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={swapTranslationDirection}
                  aria-label="Swap translation direction"
                  className="border-hair text-ink-2 hover:bg-soft flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border"
                >
                  <Icon name="swap" size={18} />
                </button>
                <span className="flex flex-1 flex-col items-center">
                  <span className="text-ink-2 text-xs">To</span>
                  <span className="text-ink text-sm font-semibold">
                    {translationDirection === translatorDirections.targetToEnglish ? 'English' : activeLanguage.name}
                  </span>
                </span>
              </div>

              <form
                onSubmit={(event) => { event.preventDefault(); void translate(); }}
                className="flex flex-col gap-3"
              >
                <textarea
                  ref={translationTextareaRef}
                  value={translationDraft}
                  onChange={(event) => {
                    cancelTranslation();
                    setTranslationDraft(event.target.value);
                    setTranslationResult('');
                    setTranslationEntry(null);
                    setTranslationError('');
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void translate();
                    }
                  }}
                  maxLength={200}
                  rows={3}
                  aria-label={`Text to translate from ${translationDirection === translatorDirections.targetToEnglish ? activeLanguage.name : 'English'}`}
                  placeholder={translationDirection === translatorDirections.targetToEnglish ? `Type ${activeLanguage.name} here…` : 'Type English here…'}
                  className="border-hair bg-panel text-ink placeholder:text-ink-3 focus:border-ink focus:ring-3 focus:ring-mark w-full resize-none rounded-md border px-3 py-2.5 text-sm outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-ink-3 text-xs">{translationDraft.length}/200</span>
                    <Pill
                      hitArea
                      muted={!translationDraft && !translationResult && !translationError && !translating}
                      disabled={!translationDraft && !translationResult && !translationError && !translating}
                      onClick={clearTranslation}
                    >
                      Clear
                    </Pill>
                  </div>
                  <Button
                    variant="dark"
                    type="submit"
                    disabled={!translationDraft.trim() || translating}
                  >
                    {translating ? 'Translating…' : 'Translate'}
                  </Button>
                </div>
              </form>

              <div className="border-hair bg-panel min-h-28 rounded-lg border p-4" aria-live="polite">
                <p className="text-ink-3 text-xs tracking-wide">
                  {translationDirection === translatorDirections.targetToEnglish ? 'English' : activeLanguage.name}
                </p>
                {translationDirection === translatorDirections.englishToTarget && translationResult && !translating ? (
                  <TranslatableResult
                    key={targetSide}
                    text={targetSide}
                    initialUnits={translationEntry ? [translationEntry] : undefined}
                    canSave={canSave}
                    isSaved={isSaved}
                    onSaveWord={onSaveWord}
                    onRemaining={setTranslationRemaining}
                    onAuthRequired={onAuthRequired}
                  />
                ) : translationResult ? (
                  <p className="text-ink mt-2 text-lg leading-relaxed break-words">{translationResult}</p>
                ) : (
                  <p className="text-ink-3 mt-2 text-sm">{translating ? 'Translating…' : 'Your translation appears here.'}</p>
                )}
              </div>
              {translationDirection === translatorDirections.targetToEnglish && translationResult && !translating && (
                <TranslationWords
                  key={`${translationDirection}:${targetSide}`}
                  germanText={targetSide}
                  initialUnits={translationEntry ? [translationEntry] : undefined}
                  canSave={canSave}
                  isSaved={isSaved}
                  onSaveWord={onSaveWord}
                  onRemaining={setTranslationRemaining}
                  onAuthRequired={onAuthRequired}
                />
              )}
              {onPutInChat && translationDirection === translatorDirections.englishToTarget && translationResult && !translating && (
                <Button variant="secondary" type="button" className="gap-1.5 self-start"
                  onClick={() => { onPutInChat(translationResult); if (!docked) onClose(); }}>
                  <Icon name="chat" size={16} /> Put in chat
                </Button>
              )}
              {translationError && <p role="alert" className="text-ink text-sm">{translationError}</p>}
              {translationRemaining !== null && (
                <p className="text-ink-3 text-xs">
                  {translationRemaining} translations left today · resets at 00:00 UTC
                </p>
              )}
            </div>
          </section>
        )}
        </div>
      </dialog>
  );
}
