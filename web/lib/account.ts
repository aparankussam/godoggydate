// web/lib/account.ts
// Account deletion — calls the deleteAccount Cloud Function, which removes
// all user data (dog profile, matches + messages, swipes, blocks, private
// docs) and the Firebase Auth user, then signs the client out.

import { getFunctions, httpsCallable } from 'firebase/functions';
import { OAuthProvider, reauthenticateWithPopup, revokeAccessToken, signOut } from 'firebase/auth';
import { getFirebase } from '../shared/utils/firebase';
import { trackEvent } from './analytics';

/**
 * Same as revokeAppleTokensBestEffort in mobile/lib/account.ts: Apple asks apps
 * with Sign in with Apple to revoke the member's Apple tokens on deletion. A
 * fresh Apple sign-in gives the token, Firebase revokes it (needs the Apple
 * provider's code flow set up in the Firebase console). Never throws: a failure
 * is recorded and deletion goes ahead. Call it first, straight from the click,
 * so the browser lets the popup open.
 */
async function revokeAppleTokensBestEffort(): Promise<void> {
  const { auth } = getFirebase();
  const user = auth.currentUser;
  if (!user?.providerData.some((provider) => provider?.providerId === 'apple.com')) return;
  try {
    const result = await reauthenticateWithPopup(user, new OAuthProvider('apple.com'));
    const token = OAuthProvider.credentialFromResult(result)?.accessToken;
    if (!token) throw new Error('Apple returned no access token');
    await revokeAccessToken(auth, token);
  } catch (error) {
    console.warn('[account] Apple token revocation skipped', error);
    if ((error as { code?: unknown })?.code !== 'auth/popup-closed-by-user') {
      trackEvent('apple_revoke_failed', { status: 0 });
    }
  }
}

export async function deleteAccount(): Promise<void> {
  // Must run first: it needs the signed-in user, which the callable deletes.
  await revokeAppleTokensBestEffort();

  const { app, auth } = getFirebase();
  const functions = getFunctions(app, 'us-central1');
  const callable = httpsCallable(functions, 'deleteAccount');
  await callable();
  try {
    await signOut(auth);
  } catch {
    // Auth user is already deleted server-side; local sign-out is best-effort.
  }
}
