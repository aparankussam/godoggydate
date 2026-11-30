import { initializeApp, getApp, getApps, type FirebaseApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, type FirebaseStorage } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth, initializeAuth, getReactNativePersistence, connectAuthEmulator, signInWithEmailAndPassword, signInWithCredential, GoogleAuthProvider, type Auth } from '@firebase/auth';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

function assertFirebaseConfig() {
  const missing = Object.entries(firebaseConfig)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length > 0) {
    throw new Error(
      `Missing Expo Firebase env vars: ${missing.join(', ')}. Check EXPO_PUBLIC_FIREBASE_* in your environment.`,
    );
  }
}

// Local QA only: point the app at the Firebase emulators (ports from
// firebase.json). Off unless EXPO_PUBLIC_USE_EMULATORS=1, and then only for the
// demo project: any other project id throws, so a real build can never be
// redirected at an emulator or expose the test sign-in. See TESTING-LOCAL.md.
export const EMULATOR_PROJECT_ID = 'demo-godoggydate';
export const USE_EMULATORS = process.env.EXPO_PUBLIC_USE_EMULATORS === '1';
// The iOS Simulator shares the Mac's network, so localhost reaches the emulators.
const EMULATOR_HOST = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST?.trim() || '127.0.0.1';
if (USE_EMULATORS && firebaseConfig.projectId !== EMULATOR_PROJECT_ID) {
  throw new Error(
    `EXPO_PUBLIC_USE_EMULATORS=1 needs EXPO_PUBLIC_FIREBASE_PROJECT_ID=${EMULATOR_PROJECT_ID} (got "${firebaseConfig.projectId}").`,
  );
}

let app: FirebaseApp;
let auth: Auth;
let db: Firestore;
let storage: FirebaseStorage;

export function getFirebase() {
  if (!app) {
    assertFirebaseConfig();
    const fresh = !getApps().length;
    app = fresh ? initializeApp(firebaseConfig) : getApp();
    try {
      auth = initializeAuth(app, {
        persistence: getReactNativePersistence(AsyncStorage),
      });
    } catch {
      auth = getAuth(app);
    }
    db = getFirestore(app);
    storage = firebaseConfig.storageBucket
      ? getStorage(app, `gs://${firebaseConfig.storageBucket}`)
      : getStorage(app);

    // Connect once. Every caller's getFunctions(app, 'us-central1') returns this
    // same instance. After a fast refresh the instances already exist and are connected.
    if (USE_EMULATORS && fresh) {
      connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
      connectFirestoreEmulator(db, EMULATOR_HOST, 8080);
      connectStorageEmulator(storage, EMULATOR_HOST, 9199);
      connectFunctionsEmulator(getFunctions(app, 'us-central1'), EMULATOR_HOST, 5001);
    }
  }

  return { app, auth, db, storage };
}

/** Local emulator testing only (TESTING-LOCAL.md): email/password against the
 *  Auth emulator. Refuses outside emulator mode, which itself refuses any
 *  project but demo-godoggydate, so this can never reach real accounts. */
export async function signInWithTestAccount(email: string, password: string): Promise<void> {
  const { auth } = getFirebase();
  if (!USE_EMULATORS || !auth.emulatorConfig) {
    throw new Error('Test sign-in is only available against the Firebase emulators.');
  }
  const signedIn = await signInWithEmailAndPassword(auth, email.trim(), password);
  // Seeded members also have a fake Google login (scripts/seed-emulator.cjs). Signing
  // in through it gives a google.com token, which storage.rules need for post photos.
  const google = signedIn.user.providerData.find((p) => p.providerId === 'google.com');
  if (!google) return;
  const fakeIdToken = JSON.stringify({ sub: google.uid, email: google.email, email_verified: true });
  await signInWithCredential(auth, GoogleAuthProvider.credential(fakeIdToken));
}
