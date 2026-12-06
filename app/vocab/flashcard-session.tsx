'use client';

import { activeLanguage } from '@/lib/languages';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/app/components/button';
import { Icon } from '@/app/components/glyph';
import { gradeCardAction, undoReviewAction, type DiscoverCard as DiscoverWord, type SessionCard } from '@/app/vocab/actions';
import { DiscoverCard, useDiscoverMeanings } from '@/app/vocab/discover-card';
import type { ReviewSummary } from '@/lib/review-session';
import { maskTarget } from '@/lib/mask-target';
import { formatInterval, Grades, previewIntervals, type Grade } from '@/lib/srs';

const BUTTONS = [
  { grade: Grades.Again, label: 'Again', help: 'I forgot' },
  { grade: Grades.Hard, label: 'Hard', help: 'I recalled it slowly' },
  { grade: Grades.Good, label: 'Good', help: 'I knew it' },
  { grade: Grades.Easy, label: 'Easy', help: 'I knew it instantly' },
];
const SENTENCE_KEY = 'starfinch_front_sentence';

type SessionItem = { kind: 'review'; card: SessionCard } | { kind: 'discover'; word: DiscoverWord };
type UndoSnapshot = { queue: SessionItem[]; summary: ReviewSummary; card: SessionCard; expectedReps: number };

function uniqueReviews(items: SessionItem[]): SessionItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (item.kind !== 'review') return true;
    if (seen.has(item.card.id)) return false;
    seen.add(item.card.id);
    return true;
  });
}

function pendingLearning(items: SessionItem[]) {
  const due = items.filter((item): item is Extract<SessionItem, { kind: 'review' }> =>
    item.kind === 'review' && (item.card.schedule.state === 1 || item.card.schedule.state === 3));
  return {
    scheduledLater: due.length,
    nextReviewAt: due.reduce<string | null>((earliest, item) =>
      !earliest || item.card.schedule.due < earliest ? item.card.schedule.due : earliest, null),
  };
}

function interleave(cards: SessionCard[], discover: DiscoverWord[]): SessionItem[] {
  const items: SessionItem[] = [];
  let nextDiscover = 0;
  cards.forEach((card, index) => {
    items.push({ kind: 'review', card });
    if ((index + 1) % 3 === 0 && nextDiscover < discover.length) {
      items.push({ kind: 'discover', word: discover[nextDiscover++] });
    }
  });
  for (; nextDiscover < discover.length; nextDiscover++) {
    items.push({ kind: 'discover', word: discover[nextDiscover] });
  }
  return items;
}

function readShowSentence() {
  try { return localStorage.getItem(SENTENCE_KEY) === '1'; } catch { return false; }
}

export function FlashcardSession({
  initialCards, discover, extra, onFinish, onReload, onKeepPractising, onSkip, keepingGoing = false,
}: {
  initialCards: SessionCard[];
  discover: DiscoverWord[];
  extra: boolean;
  onKeepPractising: () => void;
  keepingGoing?: boolean;
  onSkip: (lemma: string) => void;
  onFinish: (summary: ReviewSummary) => void;
  onReload: () => void;
}) {
  const [queue, setQueue] = useState<SessionItem[]>(() => uniqueReviews(interleave(initialCards, discover)));
  const [total] = useState(() => new Set(initialCards.map((card) => card.id)).size);
  const { meanings, loading: meaningsLoading, error: meaningsError, retry } = useDiscoverMeanings(discover);
  const [shownAt, setShownAt] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);
  const [dueComplete, setDueComplete] = useState(false);
  const [error, setError] = useState('');
  const [needsReload, setNeedsReload] = useState(false);
  const [showSentence, setShowSentence] = useState(readShowSentence);
  const [summary, setSummary] = useState<ReviewSummary>({
    reviewed: 0, added: 0, scheduledLater: 0, nextReviewAt: null, complete: false,
  });
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [undoError, setUndoError] = useState('');
  const surfaceRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);
  const undoingRef = useRef(false);
  const startedAt = useRef(0);
  const current = queue[0];
  const remaining = queue.filter((item) => item.kind === 'review').length;
  const completed = Math.max(0, total - remaining);

  useEffect(() => {
    startedAt.current = performance.now();
    surfaceRef.current?.focus();
  }, [current]);

  function advance(next: ReviewSummary, nextQueue = queue.slice(1)) {
    const finished = nextQueue.length === 0;
    const updated = { ...next, complete: finished };
    setSummary(updated);
    if (finished) {
      if (extra) onFinish(updated);
      else {
        setQueue([]);
        setDueComplete(true);
      }
    } else setQueue(nextQueue);
  }

  function finishEarly() {
    onFinish({ ...summary, ...pendingLearning(queue), complete: false });
  }

  async function handleUndo() {
    if (!undoSnapshot || savingRef.current || undoingRef.current) return;
    undoingRef.current = true;
    setSaving(true);
    setUndoError('');
    try {
      const result = await undoReviewAction(undoSnapshot.card.id, undoSnapshot.expectedReps, undoSnapshot.card.schedule.due);
      if (result.status !== 'ok') throw new Error('Undo failed');
      setQueue(uniqueReviews(undoSnapshot.queue).map((item) => item.kind === 'review' && item.card.id === undoSnapshot.card.id
        ? { ...item, card: { ...item.card, schedule: result.schedule } } : item));
      setSummary(undoSnapshot.summary);
      setShownAt(null);
      setDueComplete(false);
      setError('');
      setUndoSnapshot(null);
    } catch {
      setUndoError('Could not undo. The card changed or the review was already saved.');
      setUndoSnapshot(null);
    } finally {
      undoingRef.current = false;
      setSaving(false);
    }
  }

  function revealAnswer() {
    setShownAt(new Date());
    surfaceRef.current?.focus();
  }

  async function handleGrade(rating: Grade, gradedAt: number) {
    if (current?.kind !== 'review' || !shownAt || savingRef.current || undoingRef.current || needsReload) return;
    const card = current.card;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await gradeCardAction(card.id, rating, {
        surface: 'review_page',
        durationMs: gradedAt - startedAt.current,
        expectedReps: card.schedule.reps,
      });
      if (result.status !== 'ok') {
        const changed = result.status === 'stale' || result.status === 'not_found';
        setNeedsReload(changed);
        setError(changed
          ? 'This card changed in another tab or its review was already saved. Reload your review to continue.'
          : result.status === 'unauthenticated'
            ? 'Your session expired. Sign in again to save this review.'
            : 'Your review was not saved. Choose your rating again to retry.');
        return;
      }
      const later = result.next.state === 1 || result.next.state === 3;
      const nextQueue = queue.slice(1).filter((item) => item.kind !== 'review' || item.card.id !== card.id);
      if (later) nextQueue.splice(Math.min(3, nextQueue.length), 0,
        { kind: 'review', card: { ...card, schedule: result.next } });
      const next = {
        ...summary,
        reviewed: summary.reviewed + Number(!later),
      };
      setUndoSnapshot({ queue, summary, card, expectedReps: result.next.reps });
      setUndoError('');
      setShownAt(null);
      advance(next, nextQueue);
    } catch {
      setError('We could not confirm that your review was saved. Try the rating again; it will not be saved twice.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (!current && !dueComplete) return null;
  const card = current?.kind === 'review' ? current.card : null;
  const intervals = shownAt && card ? previewIntervals(card.schedule, shownAt) : null;
  const reverse = card?.direction === 'reverse';

  return (
    <div
      ref={surfaceRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Word review"
      className="bg-paper fixed inset-0 z-30 overflow-y-auto outline-none"
      onKeyDown={(event) => {
        // The review covers the page, so Tab must not wander into the (hidden)
        // header and nav behind it: wrap at both ends.
        if (event.key === 'Tab') {
          const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ));
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (first && last) {
            if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          }
          return;
        }
        if ((event.key === 'z' || event.key === 'Z') && !event.repeat && !event.ctrlKey && !event.metaKey && undoSnapshot && !saving
          && !(event.target instanceof HTMLInputElement && event.target.type !== 'checkbox')) {
          event.preventDefault();
          void handleUndo();
          return;
        }
        if (current?.kind !== 'review' || event.repeat || saving || needsReload) return;
        const target = event.target as HTMLElement;
        if (target.isContentEditable || target.closest('[contenteditable="true"], textarea, select')
          || (target instanceof HTMLInputElement && target.type !== 'checkbox' && target.type !== 'radio')) return;
        if (!shownAt && event.target === event.currentTarget && (event.key === ' ' || event.key === 'Enter')) {
          event.preventDefault();
          revealAnswer();
        } else if (shownAt && /^[1-4]$/.test(event.key)) {
          event.preventDefault();
          void handleGrade(Number(event.key) as Grade, event.timeStamp);
        }
      }}
    >
      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-5 px-4 py-4 sm:py-6">
      <div className="flex items-center gap-3">
        {!dueComplete ? (
          <Button variant="ghost" type="button" disabled={saving} onClick={finishEarly} className="gap-1.5 !px-2.5">
            <Icon name="x" size={18} /> End review
          </Button>
        ) : <span className="w-11" />}
        <div role="progressbar" aria-label="Review progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}
          className="bg-soft h-2 min-w-0 flex-1 overflow-hidden rounded-full">
          <div className="bg-ink h-full rounded-full transition-[width] duration-300 ease-out"
            style={{ width: `${total ? (completed / total) * 100 : 100}%` }} />
        </div>
        {undoSnapshot ? (
          <Button variant="ghost" type="button" disabled={saving} onClick={() => void handleUndo()} className="gap-1.5 !px-2.5">
            <Icon name="undo" size={18} /> Undo last rating <kbd aria-hidden="true" className="border-hair text-ink-2 hidden rounded border px-1.5 text-xs sm:inline">Z</kbd>
          </Button>
        ) : <span className="hidden w-11 sm:block" />}
      </div>
      <div className="text-center">
        <h2 className="sr-only">{extra ? 'Practice' : 'Word review'}</h2>
        <p className="text-ink-2 text-sm" role="status">
          {completed} of {total} cards · {remaining} left
        </p>
        {queue.some((item) => item.kind === 'review' && (item.card.schedule.state === 1 || item.card.schedule.state === 3))
          && <p className="text-ink-2 text-sm">Learning cards return until they graduate. You can end review and come back when they are due.</p>}
        {extra && <p className="text-ink-2 text-sm">Practising ahead: nothing here is due yet.</p>}
      </div>
      {undoError && <p className="border-accent bg-panel text-accent-ink rounded-lg border p-3" role="alert">{undoError}</p>}
      {dueComplete ? <div className="border-hair bg-panel mx-auto flex w-full max-w-[600px] flex-col gap-4 rounded-lg border p-6" role="status">
        <h3 className="font-display text-3xl">All due words done.</h3>
        <p>{summary.reviewed} {summary.reviewed === 1 ? 'word' : 'words'} reviewed and saved.</p>
        {summary.added > 0 && <p>{summary.added} new {summary.added === 1 ? 'word' : 'words'} added.</p>}
        {summary.scheduledLater > 0 && <p className="text-ink-2 text-sm">
          {summary.scheduledLater} {summary.scheduledLater === 1 ? 'word is' : 'words are'} scheduled for another review.
          {summary.nextReviewAt && ` The next is ready at ${new Date(summary.nextReviewAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`}
        </p>}
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" disabled={keepingGoing} onClick={onKeepPractising}>{keepingGoing ? 'Loading…' : 'Keep practising'}</Button>
          <Button variant="secondary" onClick={() => onFinish(summary)}>Back to my words</Button>
        </div>
      </div> : current?.kind === 'discover' ? <div className="flex flex-col gap-2">
        <p className="text-ink-2 text-center text-xs">Optional new word. It doesn&apos;t count towards your review.</p>
        <DiscoverCard key={current.word.lemma} word={current.word} meaning={meanings[current.word.lemma]}
        loading={meaningsLoading} loadError={meaningsError} onRetry={() => void retry()}
        onSkip={(lemma) => { setUndoSnapshot(null); onSkip(lemma); advance(summary); }}
        onAdded={() => { setUndoSnapshot(null); advance({ ...summary, added: summary.added + 1 }); }} />
      </div> : (
      <div key={card?.id} className="border-hair bg-panel mx-auto flex min-h-[320px] w-full animate-[fade-rise_180ms_ease-out] flex-col gap-6 rounded-lg border p-5 sm:p-8">
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <p className="text-ink-2 text-sm">{reverse ? `Recall the ${activeLanguage.name} word` : 'Recall the English meaning'}</p>
          <p className="font-display text-5xl leading-tight break-words">{reverse ? card?.translation : card?.lemma}</p>
          {!reverse && card?.exampleSentence && (
            <label className="text-ink-2 flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={showSentence} onChange={(event) => {
                setShowSentence(event.target.checked);
                try { localStorage.setItem(SENTENCE_KEY, event.target.checked ? '1' : '0'); } catch {}
              }} />
              Show sentence hint
            </label>
          )}
          {!reverse && showSentence && !shownAt && card?.exampleSentence && <p className="text-ink-2 italic">{maskTarget(card.exampleSentence, card.lemma)}</p>}
          {shownAt && (
            <div className="border-hair flex w-full animate-[fade-rise_180ms_ease-out] flex-col gap-3 border-t pt-5" role="status">
              <p className="text-2xl font-semibold">{reverse ? card?.lemma : card?.translation}</p>
              {card?.exampleSentence && (
                <p className="text-ink-2 italic">{card?.exampleSentence}</p>
              )}
              {card?.exampleSentence && card.exampleTranslation && (
                <p className="text-ink-2 text-sm">{card.exampleTranslation}</p>
              )}
            </div>
          )}
        </div>
        {error && (
          <div className="border-accent bg-panel text-accent-ink rounded-lg border p-3" role="alert">
            <p>{error}</p>
            {needsReload && <Button type="button" variant="secondary" size="sm" onClick={onReload} className="mt-2">Reload review</Button>}
          </div>
        )}
        {!shownAt ? (
          <Button variant="primary" size="lg" type="button" onClick={revealAnswer}>
            Show answer
          </Button>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-ink-2 text-center text-sm">Forgot it? Choose Again. Hard means you remembered, with effort.</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BUTTONS.map(({ grade: rating, label, help }) => (
                <button key={rating} type="button" disabled={saving || needsReload}
                  onClick={(event) => void handleGrade(rating, event.timeStamp)}
                  className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border px-2 py-3 transition-colors disabled:cursor-default disabled:opacity-50 ${rating === Grades.Good ? 'bg-yellow hover:bg-yellow-hover text-on-bright border-transparent' : 'border-control bg-panel hover:bg-soft text-ink'}`}>
                  <span className="flex items-center gap-2 font-bold"><kbd className="border-control inline-flex h-6 min-w-6 items-center justify-center rounded-sm border px-1 text-xs font-semibold">{rating}</kbd> {label}</span>
                  <span className="text-xs">{help}</span>
                  <span className="text-sm">{intervals && shownAt && (() => {
                    const interval = formatInterval(shownAt, intervals[rating]);
                    return /^[0-9]+(?:d|mo|y)$/.test(interval) ? `~${interval}` : interval;
                  })()}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="text-ink-2 text-center text-sm" role="status">
          {saving ? 'Saving review…' : 'Shortcuts: Space or Enter to reveal; 1–4 to rate from anywhere in the review.'}
        </p>
      </div>)}
      </div>
    </div>
  );
}
