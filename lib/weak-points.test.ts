import assert from 'node:assert/strict';
import test from 'node:test';

import { DE_PRACTICE_FOCUS } from '@/lib/languages/de-focus';
import { DE_TOPIC_SEEDS } from '@/lib/languages/de-topics';
import type { TopicSeed } from '@/lib/languages/types';
import { buildWeakPointGuidance } from '@/lib/prompts';
import { replySettings } from '@/lib/reply';
import { fallbackPersona as FALLBACK_PERSONA } from '@/lib/languages';
import { pickTopics } from '@/lib/topics';
import { focusKinds, recurringMistakeTypes, weakAreaLabels } from '@/lib/weak-points';

test('a mistake type has to recur before it counts', () => {
  assert.deepEqual(recurringMistakeTypes(['word_order', 'word_order', 'preposition']), []);
  assert.deepEqual(recurringMistakeTypes(['word_order', 'word_order', 'word_order']), ['word_order']);
});

test('the most frequent types win, capped at two, and "other" never counts', () => {
  const types = [
    ...Array(5).fill('other'),
    ...Array(3).fill('preposition'),
    ...Array(4).fill('case_declension'),
    ...Array(3).fill('word_order'),
  ];
  assert.deepEqual(recurringMistakeTypes(types), ['case_declension', 'preposition']);
});

test('ties go to the type seen most recently (the list is newest first)', () => {
  const types = ['word_order', 'preposition', 'word_order', 'preposition', 'word_order', 'preposition'];
  assert.deepEqual(recurringMistakeTypes(types), ['word_order', 'preposition']);
});

test('weak types map to the idea kinds that practise them', () => {
  assert.deepEqual(focusKinds(['case_declension'], DE_PRACTICE_FOCUS), ['person']);
  assert.deepEqual(focusKinds(['word_order'], DE_PRACTICE_FOCUS).sort(), ['opinion', 'plan', 'story']);
  assert.deepEqual(focusKinds([], DE_PRACTICE_FOCUS), []);
  assert.deepEqual(focusKinds(['word_order'], { labels: {}, topicKinds: {} }), []);
});

test('every German mistake type except "other" has a label, and every mapped type exists', () => {
  const labelled = new Set(Object.keys(DE_PRACTICE_FOCUS.labels));
  for (const types of Object.values(DE_PRACTICE_FOCUS.topicKinds)) {
    for (const type of types ?? []) assert.ok(labelled.has(type), type);
  }
  assert.deepEqual(weakAreaLabels(['preposition', 'nonsense'], DE_PRACTICE_FOCUS), ['prepositions']);
});

const pool: TopicSeed[] = [
  { kind: 'story', text: 's1' }, { kind: 'story', text: 's2' }, { kind: 'story', text: 's3' },
  { kind: 'person', text: 'p1' }, { kind: 'person', text: 'p2' }, { kind: 'person', text: 'p3' },
  { kind: 'opinion', text: 'o1' }, { kind: 'opinion', text: 'o2' },
];
const base = { key: 'chat', turn: 0, level: 'B1' as const, learnerMessage: 'ja' };

test('preferred kinds fill every other slot without crowding the rest out', () => {
  const picked = [0, 1, 2, 3].flatMap((turn) => pickTopics({ ...base, turn, preferKinds: ['person'] }, pool));
  assert.equal(new Set(picked).size, picked.length, 'no repeats');
  assert.equal(picked.length, 8);
  // All three 'person' ideas come in the first six slots (every other one), and
  // the other kinds still appear alongside them.
  assert.equal(picked.slice(0, 6).filter((text) => text.startsWith('p')).length, 3);
  assert.ok(picked.slice(0, 6).some((text) => !text.startsWith('p')));
});

test('the first idea offered is of a preferred kind', () => {
  for (const key of ['a', 'b', 'c', 'd', 'e']) {
    const [first] = pickTopics({ ...base, key, preferKinds: ['opinion'] }, pool);
    assert.ok(first.startsWith('o'), `${key}: ${first}`);
  }
});

test('no preference behaves as before', () => {
  assert.deepEqual(pickTopics({ ...base, preferKinds: [] }, pool), pickTopics(base, pool));
});

test('the German pool has ideas for every kind a weak point can prefer', () => {
  for (const kind of Object.keys(DE_PRACTICE_FOCUS.topicKinds)) {
    assert.ok(DE_TOPIC_SEEDS.some((seed) => seed.kind === kind), kind);
  }
});

test('the weak-point note lists what is known and stays quiet otherwise', () => {
  assert.equal(buildWeakPointGuidance([], []), '');
  const note = buildWeakPointGuidance(['prepositions'], ['der Schlüssel']);
  assert.match(note, /prepositions/);
  assert.match(note, /der Schlüssel/);
  assert.match(note, /Never quiz/);
  assert.doesNotMatch(buildWeakPointGuidance(['prepositions'], []), /often forget/);
});

test('the note reaches the system prompt only when there is something to say', () => {
  const none = replySettings('A2', FALLBACK_PERSONA, undefined, undefined, [], { mistakeTypes: [], words: [] });
  assert.doesNotMatch(none.system, /Private background/);
  const some = replySettings('A2', FALLBACK_PERSONA, undefined, undefined, [], { mistakeTypes: ['preposition'], words: [] });
  assert.match(some.system, /Private background/);
  assert.match(some.system, /prepositions/);
});
