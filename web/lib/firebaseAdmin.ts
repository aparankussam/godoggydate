import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

function getFirebaseAdminApp() {
  if (getApps().length > 0) {
    return getApps()[0];
  }

  // Emulator mode (TESTING-LOCAL.md): demo project, no credentials, and the
  // *_EMULATOR_HOST vars must route every call to the local emulators, so a
  // service account in .env.local can never be used against the live project.
  if (process.env.NEXT_PUBLIC_USE_EMULATORS === '1') {
    if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
      throw new Error('NEXT_PUBLIC_USE_EMULATORS=1 needs FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST and FIREBASE_STORAGE_EMULATOR_HOST.');
    }
    if (process.env.VERCEL_ENV === 'production' || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== 'demo-godoggydate') {
      throw new Error('NEXT_PUBLIC_USE_EMULATORS=1 is for local use with NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-godoggydate.');
    }
    return initializeApp({ projectId: 'demo-godoggydate' });
  }

  // Only the genuinely admin-only vars count toward "did someone start
  // configuring an explicit service account" — NEXT_PUBLIC_FIREBASE_PROJECT_ID
  // is the public client config and is ALWAYS set in every environment, so
  // including it here made hasAnyExplicitCredential true even with zero
  // admin credentials present, which made the throw below fire instead of
  // ever falling through to applicationDefault() — applicationDefault() was
  // unreachable dead code as long as the public project id var existed,
  // which is always. Found while locally testing the new /d/[slug] routes,
  // which use applicationDefault() via GOOGLE_APPLICATION_CREDENTIALS.
  const explicitProjectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const hasAnyExplicitCredential = Boolean(explicitProjectId || clientEmail || privateKey);
  const hasAllExplicitCredentials = Boolean(explicitProjectId && clientEmail && privateKey);

  if (hasAnyExplicitCredential && !hasAllExplicitCredentials) {
    throw new Error(
      'Incomplete Firebase Admin credentials. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY together, or rely entirely on application default credentials.',
    );
  }

  if (hasAllExplicitCredentials) {
    return initializeApp({
      credential: cert({
        projectId: explicitProjectId,
        clientEmail,
        privateKey,
      }),
    });
  }

  return initializeApp({
    credential: applicationDefault(),
    projectId: explicitProjectId ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  });
}

export function getAdminAuth() {
  return getAuth(getFirebaseAdminApp());
}

export function getAdminDb() {
  return getFirestore(getFirebaseAdminApp());
}

/** The project's default Storage bucket (finder photos on lost-dog sightings). */
export function getAdminBucket() {
  const name = process.env.FIREBASE_STORAGE_BUCKET?.trim() || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();
  if (!name) throw new Error('No Storage bucket configured (FIREBASE_STORAGE_BUCKET or NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET).');
  return getStorage(getFirebaseAdminApp()).bucket(name);
}
