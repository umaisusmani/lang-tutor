import { activeLanguage } from '@/lib/languages';
import type { PracticeFocus, TopicKind } from '@/lib/languages/types';

/**
 * What the tutor quietly knows about where this learner struggles, and how it
 * steers the conversation. Pure: the database reads live in
 * lib/services/weak-points.service.ts.
 */

export interface WeakPoints {
  /** Mistake types the learner keeps making, most frequent first. */
  mistakeTypes: string[];
  /** Words they keep forgetting in flashcards (lemmas), worst first. */
  words: string[];
}

export const NO_WEAK_POINTS: WeakPoints = { mistakeTypes: [], words: [] };

/** One slip is noise. A type has to recur before it counts as a weak point. */
export const MIN_MISTAKES = 3;
export const MAX_AREAS = 2;
export const MAX_WORDS = 3;

/**
 * The recurring types in a list of recent mistakes (newest first). Ties go to
 * whichever type was seen most recently.
 */
export function recurringMistakeTypes(types: readonly string[], max = MAX_AREAS): string[] {
  const counts = new Map<string, number>();
  for (const type of types) {
    if (type === 'other') continue;
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, count]) => count >= MIN_MISTAKES)
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([type]) => type);
}

/** Conversation-idea kinds that give practice in any of these weak types. */
export function focusKinds(
  weakTypes: readonly string[],
  focus: PracticeFocus | undefined = activeLanguage.practiceFocus,
): TopicKind[] {
  if (!focus || !weakTypes.length) return [];
  return (Object.entries(focus.topicKinds) as [TopicKind, readonly string[]][])
    .filter(([, types]) => types.some((type) => weakTypes.includes(type)))
    .map(([kind]) => kind);
}

/** The areas as the tutor is told them, e.g. "case endings (Akkusativ, Dativ)".
 * A type the language has no label for is left out rather than shown raw. */
export function weakAreaLabels(
  weakTypes: readonly string[],
  focus: PracticeFocus | undefined = activeLanguage.practiceFocus,
): string[] {
  return weakTypes.flatMap((type) => focus?.labels[type] ?? []);
}
