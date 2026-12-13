import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createChatTransport, MAX_CHAT_MESSAGE_CHARS, MAX_CHAT_MESSAGES } from '@/lib/chat-history';
import { parseChatRequest } from '@/lib/chat-request';
import type { LangTutorUIMessage } from '@/lib/chat-types';

function message(id: string, role: 'user' | 'assistant', text: string): LangTutorUIMessage {
  return { id, role, parts: [{ type: 'text', text }] };
}

function turns(count: number, text = 'Hallo'): LangTutorUIMessage[] {
  return Array.from({ length: count }, (_, i) => [
    message(`u${i}`, 'user', text),
    message(`a${i}`, 'assistant', text),
  ]).flat();
}

/** What the server makes of the request the browser would send. */
async function send(messages: LangTutorUIMessage[]) {
  let body: unknown;
  const transport = createChatTransport({
    fetch: async (_url, init) => {
      body = JSON.parse(init?.body as string);
      return new Response('data: [DONE]\n\n');
    },
  });
  await transport.sendMessages({
    trigger: 'submit-message',
    chatId: 'chat',
    messageId: undefined,
    messages,
    abortSignal: undefined,
    body: { level: 'B1' },
  });
  const parsed = parseChatRequest(body);
  assert.ok(parsed, 'the server rejected the request');
  return parsed;
}

const next = message('next', 'user', 'Und du?');

describe('chat history sent to the server', () => {
  it('keeps a long chat going, with the newest messages and the true reply count', async () => {
    const parsed = await send([...turns(60), next]);
    assert.equal(parsed.messages.length, MAX_CHAT_MESSAGES);
    assert.equal(parsed.messages.at(-1)?.id, 'next');
    assert.equal(parsed.replyCount, 60);
    assert.equal(parsed.level, 'B1');
  });

  it('leaves out replies with no text and the message the daily limit refused', async () => {
    const parsed = await send([
      message('refused', 'user', 'Hi'),
      { id: 'limit', role: 'assistant', parts: [{ type: 'data-rateLimited', data: { cap: 5, reason: 'user', signedIn: true } }] } as LangTutorUIMessage,
      message('failed', 'user', 'Hallo'),
      { id: 'empty', role: 'assistant', parts: [] },
      next,
    ]);
    assert.deepEqual(parsed.messages.map((m) => m.id), ['failed', 'next']);
  });

  it('stays inside the text limits', async () => {
    const parsed = await send([...turns(20, 'x'.repeat(MAX_CHAT_MESSAGE_CHARS + 500)), next]);
    assert.ok(parsed.messages.length < MAX_CHAT_MESSAGES);
    assert.equal(parsed.messages.at(-1)?.id, 'next');
  });
});
