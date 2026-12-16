// mobile/lib/appReview.ts
// App Review's sign-in: the code from the review notes goes to the website
// (web/app/api/auth/app-review), which answers with a custom token for the
// sealed demo account (shared/appReview.ts).

import { signInWithCustomToken } from 'firebase/auth';
import { getFirebase } from './firebase';
import { webUrl } from './webLinks';

export async function signInWithReviewCode(code: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(webUrl('/api/auth/app-review'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code.trim() }),
    });
  } catch {
    throw new Error('Couldn’t reach GoDoggyDate. Check your connection and try again.');
  }
  const data = (await response.json().catch(() => ({}))) as { token?: unknown; error?: unknown };
  if (!response.ok || typeof data.token !== 'string') {
    throw new Error(typeof data.error === 'string' ? data.error : 'Sign-in didn’t work. Please try again.');
  }
  await signInWithCustomToken(getFirebase().auth, data.token);
}
