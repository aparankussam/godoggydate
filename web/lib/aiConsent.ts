'use client';
// web/lib/aiConsent.ts
// Mirrors mobile/lib/aiConsent.ts. Before any dog data or photo goes to an AI
// provider, say which one and ask (App Store guideline 5.1.2(i); the website
// asks the same so both behave alike). The answer is kept at
// users/{uid}/private/aiConsent, and every /api/ai route refuses to run
// without it (web/lib/aiGuard.ts).

import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';

export const AI_PROVIDER = 'Google Gemini';

const AI_CONSENT_TITLE = `Use AI with ${AI_PROVIDER}?`;
const AI_CONSENT_BODY =
  `GoDoggyDate's AI tools (Roast, Texts, Letter, Apology, Review and Fill in from photos) send `
  + `your dog's Pupfile details, and for the photo tool your dog's photos, to ${AI_PROVIDER} to `
  + `write their answer. Nothing is sent until you allow it. Other features don't use AI.`;

/** What AI tools show when the owner chose "Not now". */
export const AI_CONSENT_DECLINED_MESSAGE = `AI tools stay off until you allow ${AI_PROVIDER}.`;


/** A modal <dialog> (focus trap and Escape come with it). Resolves true on Allow. */
function askInDialog(): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby', 'ai-consent-title');
    dialog.style.cssText = 'max-width:26rem;width:calc(100% - 2rem);border:2px solid #2A1F4A;border-radius:1rem;'
      + 'padding:1.25rem;background:#FFF9EC;color:#2A1F4A;box-shadow:4px 4px 0 #2A1F4A;';
    const title = document.createElement('h2');
    title.id = 'ai-consent-title';
    title.textContent = AI_CONSENT_TITLE;
    title.style.cssText = 'font-size:1.125rem;font-weight:800;margin:0 0 .5rem;';
    const body = document.createElement('p');
    body.textContent = AI_CONSENT_BODY;
    body.style.cssText = 'font-size:.875rem;line-height:1.4rem;margin:0 0 1rem;color:#4A3F6E;';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:.5rem;justify-content:flex-end;';
    const button = (label: string, primary: boolean) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'min-height:44px;padding:0 1rem;border-radius:999px;font-weight:800;border:2px solid #2A1F4A;'
        + (primary ? 'background:#FFC56B;color:#2A1F4A;' : 'background:transparent;color:#2A1F4A;');
      return b;
    };
    const notNow = button('Not now', false);
    const allow = button('Allow', true);
    row.append(notNow, allow);
    dialog.append(title, body, row);

    let answer = false;
    allow.addEventListener('click', () => { answer = true; dialog.close(); });
    notNow.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => { dialog.remove(); resolve(answer); });
    document.body.append(dialog);
    dialog.showModal();
    notNow.focus();
  });
}

/** True once the signed-in owner has allowed AI; otherwise asks, and saves a yes. Read
 *  from the database each time, so a yes taken back on another device counts here too. */
export async function ensureAiConsent(): Promise<boolean> {
  const { auth, db } = getFirebase();
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  const ref = doc(db, 'users', uid, 'private', 'aiConsent');
  const snap = await getDoc(ref).catch(() => null);
  if (snap?.get('allowed') === true) return true;
  if (!(await askInDialog())) return false;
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
