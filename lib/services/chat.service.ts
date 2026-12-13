import { activeLanguage } from '@/lib/languages';
import { convertToModelMessages, streamText, type UIMessageStreamWriter } from 'ai';

import type { LangTutorUIMessage, NoticeSource } from '@/lib/chat-types';
import { hasCorrectionCard } from '@/lib/correction-card';
import { glossText } from '@/lib/gloss';
import type { PersonaProfile } from '@/lib/personas';
import type { CefrLevel } from '@/lib/prompts';
import { CHAT_MODEL, replySettings } from '@/lib/reply';
import {
  annotateMessage,
  createConversation,
  getConversation,
  saveMessage,
} from '@/lib/services/conversation.service';
import { recordMistake } from '@/lib/services/mistake.service';
import { resolvePersona } from '@/lib/services/persona.service';
import { getRecentTopicIds, recordTopicOffers } from '@/lib/services/topic.service';
import { getWeakPoints } from '@/lib/services/weak-points.service';
import { logUsage } from '@/lib/services/usage.service';
import { getSavedLemmas } from '@/lib/services/vocab.service';
import { pickTopics, shouldOfferTopics, topicId } from '@/lib/topics';
import { detectCorrection, UnusableCorrectionError } from '@/lib/tutor';
import { focusKinds, NO_WEAK_POINTS } from '@/lib/weak-points';
import type { Conversation } from '@/lib/types/db';

/**
 * Orchestrates one chat turn: persistence, the reply stream, and the
 * correction / gloss / vocab passes that hang off it.
 *
 * Unlike the other services this doesn't wrap a table -- it sequences the
 * others. app/api/chat/route.ts stays a controller (parse the request, gate
 * anonymous traffic, build the response) and hands the work here.
 */

/**
 * Tells the learner a background step failed, without touching the reply.
 *
 * Transient (see the `notice` part in chat-types.ts). Wrapped in its own
 * try/catch because this is called from inside the `.catch` handlers below:
 * if the stream is already broken, letting this throw would turn "the gloss
 * failed" into "the whole response rejected", which is exactly what those
 * handlers exist to prevent.
 */
function notify(
  writer: UIMessageStreamWriter<LangTutorUIMessage>,
  source: NoticeSource,
  message: string,
) {
  try {
    writer.write({ type: 'data-notice', data: { source, message }, transient: true });
  } catch (err) {
    console.error('[notice] write failed:', err);
  }
}

export type ChatTurn = {
  userId: string | null;
  level: CefrLevel;
  messages: LangTutorUIMessage[];
  userText: string;
  conversation: Conversation | null;
  userMessageId: string | null;
  persona: PersonaProfile;
  /** Tutor replies so far, which may be more than `messages` holds. */
  replyCount: number;
};

export function lastUserMessageText(messages: LangTutorUIMessage[]): string {
  return lastMessageText(messages, 'user');
}

function lastMessageText(messages: LangTutorUIMessage[], role: 'user' | 'assistant'): string {
  const last = [...messages].reverse().find((m) => m.role === role);
  if (!last) return '';
  return last.parts
    .filter((p): p is Extract<typeof p, { type: 'text' }> => p.type === 'text')
    .map((p) => p.text)
    .join('\n');
}

/**
 * Everything that has to happen before the stream opens: work out which
 * conversation this turn belongs to and store what the learner wrote.
 */
export async function startChatTurn(input: {
  userId: string | null;
  level: CefrLevel;
  messages: LangTutorUIMessage[];
  conversationId?: string | null;
  replyCount?: number;
}): Promise<ChatTurn> {
  const { userId, level, messages, conversationId } = input;
  const replyCount = input.replyCount ?? messages.filter((message) => message.role === 'assistant').length;
  const userText = lastUserMessageText(messages);

  // Signed-in users get their turns persisted. The client sends the id of the
  // conversation it's showing; absent (a brand new chat) we create one, titled
  // from this first message. A forged id can't do damage -- the RLS policy on
  // messages proves ownership through the parent conversation, so an insert
  // naming someone else's conversation is rejected outright.
  let conversation: Conversation | null = null;
  if (userId && conversationId) conversation = await getConversation(conversationId);

  // An existing chat keeps the persona it was started with; a new one (and
  // every anonymous turn) gets the default. Resolved before the conversation
  // is created so the new row can record who it's with.
  const persona = await resolvePersona(conversation?.persona_id);

  if (userId && !conversationId) {
    conversation = await createConversation(userId, userText, persona.id);
  }

  // Saved before anything downstream runs: what the learner wrote is worth
  // keeping even if the reply, correction and gloss all fail. Its id comes
  // back so the correction can be attached to it once that call resolves.
  const userMessageId = conversation
    ? await saveMessage(conversation.id, 'user', userText)
    : null;

  return {
    userId,
    level,
    messages,
    userText,
    conversation,
    userMessageId,
    persona: persona.profile,
    replyCount,
  };
}

/**
 * Runs the turn against an open stream. The returned promise settles only once
 * every write has happened, so the caller must hand it straight back to
 * createUIMessageStream's `execute` -- the response closes when that promise
 * settles.
 */
export async function runChatTurn(
  turn: ChatTurn,
  writer: UIMessageStreamWriter<LangTutorUIMessage>,
): Promise<void> {
  const { userId, level, messages, userText, conversation, userMessageId, persona, replyCount } = turn;

  // Tells the client which conversation this landed in, so a brand new
  // chat's second message appends to the same one instead of forking a
  // fresh conversation every turn.
  if (conversation) {
    writer.write({
      type: 'data-conversation',
      id: 'conversation-1',
      data: { id: conversation.id },
    });
  }

  // A signed-in learner's turn that didn't make it into the database. Either
  // there's no conversation to put it in (creating one failed, or the id the
  // client sent belongs to a chat that's since been deleted) or the message
  // insert itself failed. The reply still streams normally either way, so
  // without this the chat looks fine and the turn is silently gone on reload.
  if (userId && userText.trim() && (!conversation || !userMessageId)) {
    notify(writer, 'history', "Couldn't save this message to your chat history.");
  }

  // What this learner was offered in their other chats, so the ideas below
  // start from ones they haven't seen lately. Only worth a query on a turn that
  // will actually offer ideas, and started here so it overlaps the correction
  // call instead of delaying the reply.
  const offering = shouldOfferTopics(replyCount, userText);
  const recentTopics = userId && offering
    ? getRecentTopicIds(userId, conversation?.id)
    : Promise.resolve([]);
  // Where they struggle, read the same way and for the same turns, and only
  // from before this chat began so it can't reorder the ideas mid-chat. A new
  // chat's row was created moments ago, so its own turn sees the full history.
  const weakPointsRead = userId && offering
    ? getWeakPoints(userId, conversation?.created_at)
    : Promise.resolve(NO_WEAK_POINTS);

  // Correction detection analyses the user's own message, so it needs
  // nothing from the reply — kick it off now, concurrently with the
  // reply stream below, rather than waiting for the reply to finish
  // first. IMPORTANT: `writer.merge()` is fire-and-forget (returns
  // void), and the overall response closes once this function's promise
  // settles — so this promise must be awaited below (alongside the
  // reply) or a slow correction call gets silently dropped: the stream
  // closes before its `writer.write()` ever runs. Learned this the hard
  // way — first version had no await here and the correction simply
  // never reached the client.
  const correctionDone = userText.trim()
    ? detectCorrection(userText, level, { userId })
        .then(async (correction) => {
          // One line per check, so a "the correction never showed up" report
          // can be matched to what the model actually returned.
          console.info('[correction]', {
            hasMistake: correction.hasMistake,
            usedEnglish: correction.usedEnglish,
            mistakeType: correction.mistakeType,
            hasCorrection: !!correction.correction,
          });

          // A verdict with nothing to show: "there's a mistake" (or English
          // to translate) but no corrected sentence. Rendering it would draw
          // nothing, and the learner would read that as "no mistake" -- QA
          // hit exactly that once. It's a failed check, so it's reported as
          // one, and not recorded or stored as if it were real.
          if ((correction.hasMistake || correction.usedEnglish) && !hasCorrectionCard(correction)) {
            throw new Error('correction verdict without a corrected sentence');
          }

          writer.write({ type: 'data-correction', id: 'correction-1', data: correction });

          // The corrected sentence's own gloss is saveable word-by-word too,
          // so it needs the same already-saved marks the reply's gloss gets.
          // Written from inside THIS chain rather than joined with the gloss
          // chain below: the two run concurrently and either may finish
          // first, and a write that waits on the slower one is a write that
          // can miss the stream close. Distinct ids keep them from
          // clobbering each other on the client.
          if (userId && correction.correctionGloss?.length) {
            const saved = await getSavedLemmas(
              userId,
              correction.correctionGloss.map((g) => g.lemma),
            );
            writer.write({ type: 'data-savedLemmas', id: 'saved-correction', data: saved });
          }

          await recordMistake(userId, userText, correction);
          // Attached to the USER's message row, since that's what it
          // describes -- app/page.tsx pairs it back up with the following
          // reply when rebuilding the thread.
          if (userMessageId) await annotateMessage(userMessageId, { correction });
        })
        .catch((err) => {
          if (err instanceof UnusableCorrectionError) {
            console.warn('[correction] unusable verdict:', err);
            return;
          }
          // A failed correction check shouldn't take down the whole
          // response -- the conversation reply still matters more. But say
          // so: a missing correction card otherwise reads as "no mistake".
          console.error('[correction] failed:', err);
          try {
            writer.write({
              type: 'data-correctionCheck',
              id: 'correction-check-1',
              data: { status: 'failed' },
            });
          } catch (writeErr) {
            console.error('[correction] status write failed:', writeErr);
          }
          notify(writer, 'correction', `Couldn't check your ${activeLanguage.name} this time.`);
        })
    : Promise.resolve();

  const previousReplies = messages
    .filter((message) => message.role === 'assistant')
    .slice(-2)
    .reverse()
    .map((message) => message.parts.filter((part) => part.type === 'text').map((part) => part.text).join('\n'));
  const weakPoints = await weakPointsRead;
  const topics = pickTopics({
    key: conversation?.id ?? messages[0]?.id ?? '',
    turn: replyCount,
    level,
    learnerMessage: userText,
    previousReply: previousReplies[0],
    replyBeforePrevious: previousReplies[1],
    recentlyOffered: await recentTopics,
    preferKinds: focusKinds(weakPoints.mistakeTypes),
  });
  // Joined into the Promise.all below: a write started and not awaited is
  // dropped when the stream closes.
  const topicsRecorded = userId
    ? recordTopicOffers(userId, conversation?.id ?? null, topics.map(topicId))
    : Promise.resolve();
  const result = streamText({
    ...replySettings(level, persona, previousReplies[0], previousReplies[1], topics, weakPoints),
    messages: await convertToModelMessages(messages),
    onFinish: ({ totalUsage }) => logUsage('chat', CHAT_MODEL, totalUsage, { userId }),
  });

  writer.merge(result.toUIMessageStream());

  // Reply gloss: unlike correction detection, this genuinely CANNOT start
  // until the reply text exists, so it chains off result.text rather than
  // running from the top. It's still not sequential from the client's point
  // of view -- the reply has already fully streamed to the browser by the
  // time this starts -- it's just sequential relative to the reply's own
  // completion, which is unavoidable.
  //
  // Persisting the reply chains off the same result.text the gloss uses,
  // and joins the Promise.all below for the same reason everything else
  // does: work started here that isn't awaited gets dropped when the stream
  // closes. Resolves to the new row's id so the gloss can be attached to it
  // below.
  const assistantSave = conversation
    ? Promise.resolve(result.text).then(async (replyText) => {
        const id = await saveMessage(conversation.id, 'assistant', replyText);
        // Both rows' database ids, now that the reply has one -- see the
        // `messageIds` part in chat-types.ts.
        writer.write({
          type: 'data-messageIds',
          id: 'message-ids',
          data: { user: userMessageId, assistant: id },
        });
        // Written from inside this chain so it's awaited by the Promise.all
        // below -- a write made after the stream closes is silently dropped.
        if (!id && replyText.trim()) {
          notify(writer, 'history', "Couldn't save the tutor's reply to your chat history.");
        }
        return id;
      })
    : Promise.resolve(null);

  const glossDone = Promise.resolve(result.text)
    .then((replyText) => glossText(replyText, { userId }))
    .then(async (gloss) => {
      // Streamed to the client first, persisted second: the reader
      // shouldn't wait on a database round-trip to see it.
      writer.write({ type: 'data-gloss', id: 'gloss-1', data: gloss });
      const assistantId = await assistantSave;
      if (assistantId) await annotateMessage(assistantId, { gloss });

      // Every glossed word is saveable, so all the client needs is which
      // ones are already saved -- signed-in users only, since there's no
      // vocab_entries row to check against (or anywhere to save one) for an
      // anonymous visitor.
      //
      // DEPRECATED -- was getVocabCandidates() writing 'data-vocabCandidates'
      // for the chips under each reply; see app/components/vocab-chips.tsx.
      if (userId) {
        const saved = await getSavedLemmas(
          userId,
          gloss.words.map((g) => g.lemma),
        );
        writer.write({ type: 'data-savedLemmas', id: 'saved-reply', data: saved });
      }
    })
    .catch((err) => {
      // Same rationale as the correction catch above: a failed gloss
      // must not take down a reply the user already received.
      console.error('[gloss] failed:', err);
      notify(writer, 'gloss', "Couldn't translate the reply this time.");
    });

  // `result.text` resolves once generation is complete, giving us a
  // promise to wait on for "the reply is done" without disturbing the
  // merge above. Waiting on all of them concurrently (not sequentially) is
  // the whole point -- this isn't `await correctionDone; await result.text`.
  // Omitting any one of these from this Promise.all reproduces the exact bug
  // documented above: whichever one resolves last gets its writer.write()
  // silently dropped once the stream closes.
  await Promise.all([correctionDone, result.text, glossDone, assistantSave, topicsRecorded]);
}
