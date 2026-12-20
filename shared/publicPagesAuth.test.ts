// shared/publicPagesAuth.test.ts
// Public web pages (Barkle, Excuse, Quiz…) are open to everyone, signed in or not.
// A page that says "Sign up free" or "Sign in" without checking who is visiting
// tells a signed-in member they look logged out. This fails if one does.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const SIGNED_OUT_WORDS = /Sign up free|Sign up|Sign in|Get started|Log in/;
// Uses the shared signed-in aware link, reads the auth state itself, or renders
// <BusinessGate>, which reads the session (importing it from there doesn't count).
const KNOWS_WHO = /AppLink|onAuthStateChanged|<BusinessGate/;
// Only ever shown to signed-out visitors, so their wording is right as is.
const SIGNED_OUT_ONLY = new Set(['components/AuthModal.tsx', 'components/SignInGate.tsx']);
// Only ever shown to someone signed in; its "Sign in" is a step they do later in the home-screen app.
const SIGNED_IN_ONLY = new Set(['components/business/NotificationsCard.tsx']);

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return name.endsWith('.tsx') ? [path] : [];
  });
}

test('public pages only say "Sign up" or "Sign in" when they know who is visiting', () => {
  const files = [...tsxFiles(join(WEB, 'app')), ...tsxFiles(join(WEB, 'components'))]
    .map((path) => relative(WEB, path))
    // Pages under app/app/ sit behind sign-in.
    .filter((path) => !path.startsWith('app/app/') && !SIGNED_OUT_ONLY.has(path) && !SIGNED_IN_ONLY.has(path));
  assert.ok(files.includes('app/barkle/page.tsx'), 'test should see the Barkle page');

  const blind = files.filter((path) => {
    const source = readFileSync(join(WEB, path), 'utf8');
    return SIGNED_OUT_WORDS.test(source) && !KNOWS_WHO.test(source);
  });
  assert.deepEqual(blind, [], 'Use <AppLink> (web/components/AppLink.tsx) instead of a fixed "Sign up free" link');
});
