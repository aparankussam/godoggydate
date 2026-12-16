import test from 'node:test';
import assert from 'node:assert/strict';
import { isAppReviewId, reviewCodeMatches, sameReviewWorld } from './appReview.ts';

test('only appreview_ ids are demo accounts', () => {
  assert.equal(isAppReviewId('appreview_dog1'), true);
  assert.equal(isAppReviewId('appreview_reviewer'), true);
  assert.equal(isAppReviewId('user_x'), false);
  assert.equal(isAppReviewId('xappreview_dog1'), false);
  assert.equal(isAppReviewId(''), false);
  assert.equal(isAppReviewId(undefined), false);
  assert.equal(isAppReviewId(null), false);
});

test('demo and real accounts are never in the same world', () => {
  assert.equal(sameReviewWorld('appreview_a', 'appreview_b'), true);
  assert.equal(sameReviewWorld('u1', 'u2'), true);
  assert.equal(sameReviewWorld('appreview_a', 'u2'), false);
  assert.equal(sameReviewWorld('u1', 'appreview_b'), false);
});

test('the review code must match exactly, and a short configured code turns sign-in off', () => {
  const code = 'Kq7m2Xv9pLw4Rt8Zb3Ny';
  assert.equal(reviewCodeMatches(code, code), true);
  assert.equal(reviewCodeMatches('Kq7m2Xv9pLw4Rt8Zb3Nz', code), false);
  assert.equal(reviewCodeMatches(code.slice(0, -1), code), false);
  assert.equal(reviewCodeMatches(`${code}x`, code), false);
  assert.equal(reviewCodeMatches('', code), false);
  assert.equal(reviewCodeMatches(123, code), false);
  assert.equal(reviewCodeMatches(undefined, code), false);
  assert.equal(reviewCodeMatches('short-code-1234', 'short-code-1234'), false);
  assert.equal(reviewCodeMatches('anything', undefined), false);
  assert.equal(reviewCodeMatches('', ''), false);
});

test('case, spaces and dashes in the code do not matter', () => {
  const code = 'kq7m2-xv9pl-w4rt8-zb3ny';
  assert.equal(reviewCodeMatches('Kq7m2-xv9pl-w4rt8-zb3ny', code), true);
  assert.equal(reviewCodeMatches('kq7m2xv9plw4rt8zb3ny', code), true);
  assert.equal(reviewCodeMatches(' KQ7M2 XV9PL W4RT8 ZB3NY ', code), true);
  assert.equal(reviewCodeMatches('kq7m2-xv9pl-w4rt8-zb3nz', code), false);
  assert.equal(reviewCodeMatches('a-b-c-d-e-f-g-h-i-j-k-l-m-n-o', 'a-b-c-d-e-f-g-h-i-j-k-l-m-n-o'), false, 'under 16 once dashes are gone');
});
