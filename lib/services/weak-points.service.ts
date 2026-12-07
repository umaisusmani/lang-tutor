import { createClient } from '@/lib/supabase/server';
import {
  MAX_WORDS,
  NO_WEAK_POINTS,
  recurringMistakeTypes,
  type WeakPoints,
} from '@/lib/weak-points';

/**
 * Read-only: where this learner struggles, from data the app already keeps.
 * Both reads fail soft -- no history is a normal answer, and a database hiccup
 * must never cost the learner a reply.
 */

const MISTAKE_WINDOW_DAYS = 30;
const MISTAKE_ROWS = 100;

/**
 * `before` pins the mistakes to those made before this chat began. Without it,
 * a mistake made mid-chat could change which ideas rank first and repeat one
 * the tutor already used (see the ordering note in pickTopics).
 */
export async function getWeakPoints(userId: string, before?: string): Promise<WeakPoints> {
  try {
    const supabase = await createClient();
    const since = new Date(Date.now() - MISTAKE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();

    let mistakes = supabase
      .from('mistake_history')
      .select('mistake_type')
      .eq('user_id', userId)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(MISTAKE_ROWS);
    if (before) mistakes = mistakes.lt('created_at', before);

    const forgotten = supabase
      .from('cards')
      .select('lapses, vocab_entries(lemma)')
      .eq('user_id', userId)
      .eq('kind', 'vocab_cloze')
      .eq('suspended', false)
      .gt('lapses', 0)
      .order('lapses', { ascending: false })
      .limit(MAX_WORDS);

    const [mistakeResult, wordResult] = await Promise.all([mistakes, forgotten]);
    if (mistakeResult.error) console.error('[weak-points] mistakes read failed:', mistakeResult.error.message);
    if (wordResult.error) console.error('[weak-points] words read failed:', wordResult.error.message);

    const types = (mistakeResult.data ?? []).map((row) => row.mistake_type as string);
    // The embedded relation comes back as an object for a to-one FK, but be
    // tolerant of an array so a schema-cache quirk can't throw here.
    const words = ((wordResult.data ?? []) as unknown as { vocab_entries: { lemma: string } | { lemma: string }[] | null }[])
      .flatMap((row) => (Array.isArray(row.vocab_entries) ? row.vocab_entries : row.vocab_entries ? [row.vocab_entries] : []))
      .map((entry) => entry.lemma)
      .filter(Boolean);

    return { mistakeTypes: recurringMistakeTypes(types), words };
  } catch (err) {
    console.error('[weak-points] read failed:', err);
    return NO_WEAK_POINTS;
  }
}
