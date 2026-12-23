// mobile/lib/aiConsent.ts
// Mirrors web/lib/aiConsent.ts. App Store guideline 5.1.2(i): before any dog
// data or photo goes to an AI provider, say which one and ask. The answer is
// kept at users/{uid}/private/aiConsent, and every /api/ai route refuses to
// run without it, so a modified app can't skip the question.

import { Alert } from 'react-native';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getFirebase } from './firebase';

export const AI_PROVIDER = 'Google Gemini';

const AI_CONSENT_TITLE = `Use AI with ${AI_PROVIDER}?`;
const AI_CONSENT_BODY =
  `GoDoggyDate's AI tools (Roast, Texts, Letter, Apology, Review and Fill in from photos) send `
  + `your dog's Pupfile details, and for the photo tool your dog's photos, to ${AI_PROVIDER} to `
  + `write their answer. Nothing is sent until you allow it. Other features don't use AI.`;

/** What AI tools show when the owner chose "Not now". */
export const AI_CONSENT_DECLINED_MESSAGE = `AI tools stay off until you allow ${AI_PROVIDER}.`;


/** True once the signed-in owner has allowed AI; otherwise asks, and saves a yes. Read
 *  from the database each time, so a yes taken back on another device counts here too. */
export async function ensureAiConsent(): Promise<boolean> {
  const { auth, db } = getFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  const ref = doc(db, 'users', uid, 'private', 'aiConsent');
  const snap = await getDoc(ref).catch(() => null);
  if (snap?.get('allowed') === true) return true;

  const allowed = await new Promise<boolean>((resolve) =>
    Alert.alert(AI_CONSENT_TITLE, AI_CONSENT_BODY, [
      { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Allow', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
  if (!allowed) return false;
  await setDoc(ref, { allowed: true, provider: AI_PROVIDER, at: serverTimestamp() }).catch(() => {
    throw new Error('Couldn’t save your answer. Check your connection and try again.');
  });
  return true;
}

/** Whether the signed-in owner has allowed AI, for the Settings switch. Throws when it can't be read. */
export async function readAiConsent(): Promise<boolean> {
  const { auth, db } = getFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  return (await getDoc(doc(db, 'users', uid, 'private', 'aiConsent'))).get('allowed') === true;
}

/**
 * Takes the yes back (App Store guideline 5.1.1: consent has to be as easy to
 * withdraw as to give). The record is deleted, so every /api/ai route refuses
 * again and the next AI tool asks first.
 */
export async function withdrawAiConsent(): Promise<void> {
  const { auth, db } = getFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  await deleteDoc(doc(db, 'users', uid, 'private', 'aiConsent'));
}

/** Call first in every AI request: throws a friendly error when the owner says "Not now". */
export async function requireAiConsent(): Promise<void> {
  if (!(await ensureAiConsent())) throw new Error(AI_CONSENT_DECLINED_MESSAGE);
}
