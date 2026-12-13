/**
 * What the browser sends to /api/chat. The thread on screen keeps everything;
 * the request carries only recent text, so it stays inside the server's limits
 * (lib/chat-request.ts) however long the chat gets.
 */

import { DefaultChatTransport } from 'ai';

import type { LangTutorUIMessage } from '@/lib/chat-types';

export const MAX_CHAT_MESSAGES = 40;
export const MAX_CHAT_MESSAGE_CHARS = 4_000;
export const MAX_CHAT_TOTAL_TEXT_CHARS = 48_000;

/**
 * The newest messages that fit, text parts only. `replyCount` is the tutor's
 * replies in the whole chat: the server paces conversation ideas by it, and
 * counting the trimmed list would stall once a chat outgrew the window.
 */
export function recentChatHistory(messages: readonly LangTutorUIMessage[]) {
  const sendable: LangTutorUIMessage[] = [];
  for (const message of messages) {
    // A turn refused by the daily limit never reached the tutor.
    if (message.parts.some((part) => part.type === 'data-rateLimited')) {
      if (sendable.at(-1)?.role === 'user') sendable.pop();
      continue;
    }
    const parts = message.parts.flatMap((part) =>
      part.type === 'text' && part.text.trim()
        ? [{ type: 'text' as const, text: part.text.slice(0, MAX_CHAT_MESSAGE_CHARS) }]
        : [],
    );
    // A reply that failed or was stopped before its first word has no text.
    if (parts.length) sendable.push({ id: message.id, role: message.role, parts });
  }

  let chars = 0;
  let start = sendable.length;
  while (start > 0 && sendable.length - start < MAX_CHAT_MESSAGES) {
    chars += sendable[start - 1].parts.reduce((sum, part) => sum + (part.type === 'text' ? part.text.length : 0), 0);
    if (chars > MAX_CHAT_TOTAL_TEXT_CHARS) break;
    start -= 1;
  }

  return {
    messages: sendable.slice(start),
    replyCount: sendable.filter((message) => message.role === 'assistant').length,
  };
}

export function createChatTransport(options: { fetch?: typeof fetch } = {}) {
  return new DefaultChatTransport<LangTutorUIMessage>({
    ...options,
    prepareSendMessagesRequest: ({ id, messages, body, trigger, messageId }) => ({
      body: { ...body, id, trigger, messageId, ...recentChatHistory(messages) },
    }),
  });
}
