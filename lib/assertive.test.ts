import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assertiveGate, retypeMatches } from '@/lib/assertive';
import type { LangTutorUIMessage } from '@/lib/chat-types';

const learner: LangTutorUIMessage = { id: 'u', role: 'user', parts: [{ type: 'text', text: 'Ich haben Hunger.' }] };

function reply(...parts: LangTutorUIMessage['parts']): LangTutorUIMessage {
  return { id: 'a', role: 'assistant', parts };
}

function verdict(hasMistake: boolean, usedEnglish = false): LangTutorUIMessage['parts'][number] {
  return {
    type: 'data-correction',
    data: {
      hasMistake,
      usedEnglish,
      mistakeType: hasMistake ? 'verb_conjugation' : null,
      correction: hasMistake || usedEnglish ? 'Ich habe Hunger.' : null,
      correctionTranslation: null,
      correctionGloss: null,
      explanation: null,
    },
  };
}

test('a mistake holds the reply until the learner has retyped', () => {
  const messages = [learner, reply({ type: 'text', text: 'Oh!' }, verdict(true))];
  assert.equal(assertiveGate(messages, 0, true, false), 'retype');
  assert.equal(assertiveGate(messages, 0, false, false), 'retype');
  assert.equal(assertiveGate(messages, 0, false, true), 'open');
});

test('the reply is hidden while the check is still running', () => {
  assert.equal(assertiveGate([learner], 0, true, false), 'checking');
  assert.equal(assertiveGate([learner, reply({ type: 'text', text: 'Oh' })], 0, true, false), 'checking');
});

test('a clean message, English only, a failed or a missing check all open the gate', () => {
  assert.equal(assertiveGate([learner, reply(verdict(false))], 0, true, false), 'open');
  assert.equal(assertiveGate([learner, reply(verdict(false, true))], 0, true, false), 'open');
  assert.equal(assertiveGate([learner, reply({ type: 'data-correctionCheck', data: { status: 'failed' } })], 0, true, false), 'open');
  assert.equal(assertiveGate([learner, reply({ type: 'text', text: 'Oh!' })], 0, false, false), 'open');
});

test('turns that were not sent in assertive mode are never held', () => {
  assert.equal(assertiveGate([learner, reply(verdict(true))], null, false, false), 'open');
});

test('a retype ignores case, punctuation and missing umlauts', () => {
  assert.ok(retypeMatches('ich habe hunger', 'Ich habe Hunger.', 'Ich haben Hunger.'));
  assert.ok(retypeMatches('Ich gehe uber die Strasse', 'Ich gehe über die Straße.', 'Ich gehen über die Straße.'));
  assert.ok(!retypeMatches('Ich haben Hunger', 'Ich habe Hunger.', 'Ich haben Hunger.'));
});

test('an umlaut that was the correction itself has to be typed', () => {
  assert.ok(!retypeMatches('die Apfel', 'die Äpfel', 'die Apfel'));
  assert.ok(retypeMatches('die Äpfel', 'die Äpfel', 'die Apfel'));
});
