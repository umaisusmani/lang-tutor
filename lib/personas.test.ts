import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FALLBACK_PERSONA, toPersonaProfile } from '@/lib/personas';
import type { Persona } from '@/lib/types/db';

const row = { ...FALLBACK_PERSONA, avatar_url: null } as Persona;

test('a row without a picture borrows the one shipped for the same person', () => {
  assert.equal(toPersonaProfile(row).avatar_url, FALLBACK_PERSONA.avatar_url);
});

test('a picture on the row wins', () => {
  assert.equal(toPersonaProfile({ ...row, avatar_url: '/other.webp' }).avatar_url, '/other.webp');
});

test('someone else does not get that face', () => {
  assert.equal(toPersonaProfile({ ...row, name: 'Somebody' }).avatar_url, null);
});
