// shared/businessLegal.test.ts
// The business sign-up form tells people to agree to the listing terms and points at the
// privacy policy. This fails if a link there lands on nothing.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../web/${path}`, import.meta.url)), 'utf8');
const signup = read('components/business/BusinessSignup.tsx');

test('every terms anchor the sign-up form links to exists on the terms page', () => {
  const anchors = [...signup.matchAll(/href="\/terms#([\w-]+)"/g)].map((m) => m[1]);
  assert.ok(anchors.length > 0, 'the form should link to the listing terms');
  const terms = read('app/terms/page.tsx');
  for (const anchor of anchors) assert.ok(terms.includes(`id="${anchor}"`), `terms page has no id="${anchor}"`);
});

test('the sign-up form links the privacy policy, which says what a listing keeps', () => {
  assert.match(signup, /href="\/privacy"/);
  assert.ok(read('app/privacy/page.tsx').includes('If you list a business'));
});
