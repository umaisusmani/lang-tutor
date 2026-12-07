import { createClient } from '@/lib/supabase/server';

/**
 * Reads and writes `topic_offers`: which conversation ideas (lib/topics.ts) a
 * learner has already been offered. Both calls fail soft -- a missing table or
 * a database hiccup means "no history", never a failed chat turn.
 */

/** Enough to cover several chats' worth of offers without reading the table. */
export const RECENT_TOPIC_LIMIT = 60;

/**
 * Ideas this learner was offered in OTHER chats, newest first. The current chat
 * is left out on purpose: its own offers must not reorder the pool halfway
 * through, or the "no repeats within a chat" walk in pickTopics would shift.
 */
export async function getRecentTopicIds(
  userId: string,
  excludeConversationId?: string | null,
): Promise<string[]> {
  try {
    const supabase = await createClient();
    let query = supabase
      .from('topic_offers')
      .select('topic_id')
      .eq('user_id', userId)
      .order('offered_at', { ascending: false })
      .limit(RECENT_TOPIC_LIMIT);
    if (excludeConversationId) query = query.or(`conversation_id.is.null,conversation_id.neq.${excludeConversationId}`);

    const { data, error } = await query;
    if (error) {
      console.error('[topic.service] read failed:', error.message);
      return [];
    }
    return (data ?? []).map((row) => row.topic_id as string);
  } catch (err) {
    console.error('[topic.service] read failed:', err);
    return [];
  }
}

export async function recordTopicOffers(
  userId: string,
  conversationId: string | null,
  topicIds: readonly string[],
): Promise<void> {
  if (!topicIds.length) return;
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('topic_offers').insert(
      topicIds.map((topic_id) => ({ user_id: userId, conversation_id: conversationId, topic_id })),
    );
    if (error) console.error('[topic.service] write failed:', error.message);
  } catch (err) {
    console.error('[topic.service] write failed:', err);
  }
}
