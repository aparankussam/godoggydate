// POST /api/auth/app-review { code } → { token }
// App Review's sign-in (shared/appReview.ts). The iPhone app sends the code from
// the review notes. A right code builds or repairs the demo world and returns a
// Firebase custom token for the demo reviewer. Off unless APP_REVIEW_CODE (16+
// characters) is set on the server; remove it to switch sign-in off.

import { NextResponse } from 'next/server';
import { APP_REVIEWER_UID, reviewCodeMatches } from '../../../../../shared/appReview';
import { ensureAppReviewWorld } from '../../../../lib/appReview';
import { getAdminAuth } from '../../../../lib/firebaseAdmin';
import { siteUrl } from '../../../../lib/site';
import { clientIp, createRateLimiter, readTextCapped } from '../../../../lib/requestGuards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Per instance. The code is long and random, so this only blunts floods.
const limiter = createRateLimiter(5, 60_000);

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const expected = process.env.APP_REVIEW_CODE?.trim();
  if (!expected || expected.length < 16) return fail('App Review sign-in is turned off.', 503);
  if (limiter.hit(clientIp(request))) return fail('Too many tries. Wait a minute and try again.', 429);

  const body = await readTextCapped(request, 1024);
  if (body === null) return fail('Request too large.', 413);
  let code: unknown;
  try {
    code = (JSON.parse(body) as { code?: unknown })?.code;
  } catch {
    code = undefined;
  }
  if (!reviewCodeMatches(typeof code === 'string' ? code.trim() : code, expected)) {
    return fail('That code isn’t right. Check the App Review notes and try again.', 401);
  }

  try {
    // The photos come from the live site in production, so a preview or a challenged host can't stop sign-in.
    await ensureAppReviewWorld(process.env.NODE_ENV === 'production' ? siteUrl : new URL(request.url).origin);
    const token = await getAdminAuth().createCustomToken(APP_REVIEWER_UID);
    return NextResponse.json({ token });
  } catch (error) {
    console.error('[app-review] could not set up the demo account', error);
    return fail('The demo account couldn’t be set up. Please try again in a minute.', 503);
  }
}
