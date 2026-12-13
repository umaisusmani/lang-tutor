/**
 * Assertive mode: when the learner's message has a mistake, the tutor's reply
 * stays hidden until they have typed one more attempt at the sentence. The
 * reply is generated as usual and only held back on screen, and the attempt
 * never leaves the browser -- so it costs no tokens and no daily message.
 */

import type { LangTutorUIMessage } from '@/lib/chat-types';
import { activeLanguage } from '@/lib/languages';
import { lowercaseTargetText } from '@/lib/language-case';
import { stripPunctuation } from '@/lib/text';

export const ASSERTIVE_COOKIE = 'assertive_mode';

/** `checking`: the verdict isn't in yet. `retype`: waiting for the learner. */
export type AssertiveGate = 'open' | 'checking' | 'retype';

/**
 * Where the turn starting at `messages[userIndex]` stands. Anything that isn't
 * a confirmed mistake opens the gate, so a failed or missing check can never
 * leave a reply stuck out of sight.
 */
export function assertiveGate(
  messages: readonly LangTutorUIMessage[],
  userIndex: number | null,
  busy: boolean,
  retried: boolean,
): AssertiveGate {
  if (userIndex === null || retried || messages[userIndex]?.role !== 'user') return 'open';
  const next = messages[userIndex + 1];
  const parts = next?.role === 'assistant' ? next.parts : [];
  if (parts.some((part) => part.type === 'data-rateLimited')) return 'open';
  for (const part of parts) {
    if (part.type === 'data-correction') {
      return part.data.hasMistake && part.data.correction ? 'retype' : 'open';
    }
    if (part.type === 'data-correctionCheck') return 'open';
  }
  return busy ? 'checking' : 'open';
}

function words(sentence: string): string {
  return sentence
    .split(/\s+/)
    .map((word) => lowercaseTargetText(stripPunctuation(word)))
    .filter(Boolean)
    .join(' ');
}

function fold(sentence: string): string {
  return (activeLanguage.retypeFolds ?? []).reduce(
    (text, [from, to]) => text.replaceAll(from, to),
    sentence,
  );
}

/**
 * Whether the attempt is the corrected sentence, ignoring case and punctuation.
 * Letters the learner's keyboard may lack are forgiven too, unless that would
 * also accept what they first wrote (a correction of "Apfel" to "Äpfel").
 */
export function retypeMatches(attempt: string, corrected: string, original: string): boolean {
  const typed = words(attempt);
  const target = words(corrected);
  if (typed === target) return true;
  return fold(typed) === fold(target) && fold(words(original)) !== fold(target);
}
