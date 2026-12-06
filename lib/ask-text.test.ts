import assert from 'node:assert/strict';
import { test } from 'node:test';

import { tidyAnswer } from './ask-text';

test('a complete answer is returned unchanged', () => {
  const answer = 'The verb goes to the end in a subordinate clause. **Ich weiß, dass er kommt.**';
  assert.equal(tidyAnswer(answer), answer);
});

test('a fragment after the last full sentence is dropped', () => {
  const cut = 'It is the dative case here. The preposition **mit** always takes the dat';
  assert.equal(tidyAnswer(cut), 'It is the dative case here.');
});

test('a dangling ** is removed so the rest of the panel does not render bold', () => {
  assert.equal(tidyAnswer('Use **gehen** for walking. For vehicles use **'), 'Use **gehen** for walking.');
});

test('a short unfinished answer is kept and marked with an ellipsis rather than gutted', () => {
  assert.equal(tidyAnswer('Because the verb must go to the'), 'Because the verb must go to the…');
});

test('a bullet whose text never arrived is dropped', () => {
  assert.equal(tidyAnswer('Two ways:\n- **sein** for states.\n- '), 'Two ways:\n- **sein** for states.');
});

test('an unmatched italic marker is removed', () => {
  assert.equal(tidyAnswer('This is a *note about gender.'), 'This is a note about gender.');
});

test('empty input stays empty', () => {
  assert.equal(tidyAnswer('   '), '');
});
