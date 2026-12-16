// web/lib/appReview.ts (server only)
// Builds the App Review demo world in Barkhaven, NV (shared/appReview.ts), and
// repairs whatever is missing on every review sign-in:
// - the reviewer's dog, Pretzel;
// - three demo dogs: Mochi and Waffles already like Pretzel (a WOOF matches),
//   and Juniper is matched with a short chat;
// - two live Neighbarkhood posts and one upcoming Pack Day.
// Nothing is overwritten, so the reviewer's own edits survive. After "Delete
// account", the next sign-in builds Pretzel again. Real members never see any of it.

import { createHash } from 'crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { APP_REVIEWER_UID, APP_REVIEW_TOWN } from '../../shared/appReview';
import { postExpiresAtMs } from '../../shared/cityFeed';
import { toPrivateSavedDogProfile, toPublicSavedDogProfile, type SavedDogProfile } from '../../shared/profile';
import { getAdminAuth, getAdminBucket, getAdminDb } from './firebaseAdmin';

const MOCHI = 'appreview_dog1';
const WAFFLES = 'appreview_dog2';
const JUNIPER = 'appreview_dog3';
const PHOTO_COUNT = 12; // web/public/app-review/1.jpg … 12.jpg, three per dog
const TIME_ZONE = 'America/Los_Angeles';

// Every demo dog wears Kaju's photos, so every one is a dachshund. energyLevel is 0–100.
type Dog = { uid: string; owner: string; photoFrom: number; lat: number; lng: number } & Omit<SavedDogProfile, 'photos'>;

const DOGS: Dog[] = [
  {
    uid: APP_REVIEWER_UID, owner: 'App Review', photoFrom: 1, lat: APP_REVIEW_TOWN.lat, lng: APP_REVIEW_TOWN.lng,
    name: 'Pretzel', breed: 'Dachshund mix', age: 'adult', sex: 'M', size: 'M', energyLevel: 70,
    temperament: ['Friendly 😊', 'Playful 🎮'], playStyles: ['loves fetch 🎾', 'explorer 👃'],
    bio: 'Demo profile for App Review. Loves fetch and a long sniff around the park.',
  },
  {
    uid: MOCHI, owner: 'Sam', photoFrom: 4, lat: APP_REVIEW_TOWN.lat + 0.02, lng: APP_REVIEW_TOWN.lng + 0.01,
    name: 'Mochi', breed: 'Miniature Dachshund', age: 'adult', sex: 'F', size: 'S', energyLevel: 50,
    temperament: ['Friendly 😊', 'Loves every dog 🎉'], playStyles: ['gentle play 🐾'],
    bio: 'Short legs, big opinions. Always up for a slow walk.',
  },
  {
    uid: WAFFLES, owner: 'Alex', photoFrom: 7, lat: APP_REVIEW_TOWN.lat - 0.015, lng: APP_REVIEW_TOWN.lng + 0.02,
    name: 'Waffles', breed: 'Dachshund', age: 'puppy', sex: 'M', size: 'M', energyLevel: 90,
    temperament: ['Playful 🎮', 'Energetic ⚡'], playStyles: ['wrestling 🤼', 'high-energy runner ⚡'],
    bio: 'Hosts the Saturday pack walk. Will bring a spare ball.',
  },
  {
    uid: JUNIPER, owner: 'Jordan', photoFrom: 10, lat: APP_REVIEW_TOWN.lat + 0.01, lng: APP_REVIEW_TOWN.lng - 0.02,
    name: 'Juniper', breed: 'Dachshund', age: 'adult', sex: 'F', size: 'M', energyLevel: 60,
    temperament: ['Gentle 🕊️', 'Calm 🧘'], playStyles: ['loves fetch 🎾', 'calm 🧘'],
    bio: 'Quiet until there is a frisbee.',
  },
];

const isAlreadyThere = (error: unknown) => {
  const code = (error as { code?: unknown })?.code;
  return code === 6 || code === 'already-exists' || code === 'auth/uid-already-exists';
};
const ifMissing = (write: Promise<unknown>) => write.then(() => true, (error) => {
  if (isAlreadyThere(error)) return false;
  throw error;
});

/** The 12 photos in Storage, uploaded once from the site's own public folder. */
async function photoUrls(origin: string): Promise<string[]> {
  const db = getAdminDb();
  const worldRef = db.doc('appReview/world');
  const saved = (await worldRef.get()).get('photos');
  if (Array.isArray(saved) && saved.length === PHOTO_COUNT) return saved as string[];

  const bucket = getAdminBucket();
  const emulator = process.env.FIREBASE_STORAGE_EMULATOR_HOST?.trim();
  const base = emulator ? `http://${emulator}` : 'https://firebasestorage.googleapis.com';
  const urls = await Promise.all(Array.from({ length: PHOTO_COUNT }, async (_, i) => {
    const response = await fetch(`${origin}/app-review/${i + 1}.jpg`);
    if (!response.ok) throw new Error(`demo photo ${i + 1}: HTTP ${response.status}`);
    const path = `appReview/photos/${i + 1}.jpg`;
    // The same token from every sign-in, so two at once can't strand each other's URLs. The photos are public anyway.
    const token = createHash('sha256').update(path).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');
    await bucket.file(path).save(Buffer.from(await response.arrayBuffer()), {
      resumable: false,
      metadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=86400', metadata: { firebaseStorageDownloadTokens: token } },
    });
    return `${base}/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
  }));
  await worldRef.set({ photos: urls });
  return urls;
}

/** Epoch ms of `hour`:00 in Barkhaven `daysAhead` days from now, with its local date. */
function townTime(daysAhead: number, hour: number): { ms: number; localDate: string; localTime: string } {
  const localDate = new Date(Date.now() + daysAhead * 86_400_000).toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
  const asUtc = Date.parse(`${localDate}T${String(hour).padStart(2, '0')}:00:00Z`);
  const shown = new Date(asUtc).toLocaleString('en-US', { timeZone: TIME_ZONE, hour12: false });
  const offset = asUtc - Date.parse(`${shown} UTC`);
  return { ms: asUtc + offset, localDate, localTime: `${String(hour).padStart(2, '0')}:00` };
}

export async function ensureAppReviewWorld(origin: string): Promise<void> {
  const db = getAdminDb();
  const auth = getAdminAuth();
  const now = Date.now();

  // Sign-in accounts first: a dog doc without one is deleted as an orphan (onDogProfileFounding).
  await Promise.all(DOGS.map((d) => ifMissing(auth.createUser({ uid: d.uid, displayName: d.owner }))));

  const photos = await photoUrls(origin);
  await Promise.all(DOGS.map(async ({ uid, owner: _owner, photoFrom, ...fields }) => {
    const profile: SavedDogProfile = {
      ...fields,
      // No public page: /d/ links take letters and digits only (web/lib/dogSlug.ts), and demo dogs stay off the web.
      publicPage: false,
      city: APP_REVIEW_TOWN.city,
      state: APP_REVIEW_TOWN.state,
      photos: photos.slice(photoFrom - 1, photoFrom + 2),
      ownerId: uid,
      createdAt: now,
      updatedAt: now,
    };
    const created = await ifMissing(db.doc(`dogs/${uid}`).create(JSON.parse(JSON.stringify(toPublicSavedDogProfile(profile)))));
    if (created) await db.doc(`users/${uid}/private/dogProfile`).set(JSON.parse(JSON.stringify(toPrivateSavedDogProfile(profile))));
  }));

  const like = (from: string, to: string) =>
    ifMissing(db.doc(`swipes/${from}/decisions/${to}`).create({ action: 'like', timestamp: Timestamp.now(), targetUserId: to, targetDogId: to }));
  await Promise.all([like(MOCHI, APP_REVIEWER_UID), like(WAFFLES, APP_REVIEWER_UID)]);

  // Juniper and Pretzel already matched, with a short chat.
  const matchId = `${JUNIPER}_${APP_REVIEWER_UID}`;
  const at = (minutesAgo: number) => Timestamp.fromMillis(now - minutesAgo * 60_000);
  {
    // One batch: the match never exists without its chat and swipes.
    const batch = db.batch();
    batch.create(db.doc(`matches/${matchId}`), {
      dog1Id: JUNIPER, dog2Id: APP_REVIEWER_UID, dog1UserId: JUNIPER, dog2UserId: APP_REVIEWER_UID,
      chatUnlocked: false, dog1ChatUnlocked: false, dog2ChatUnlocked: false,
      createdAt: at(180), lastMessage: 'New message', lastMessageTime: at(30), lastMessageFromUid: JUNIPER,
      dog1LastReadAt: at(30), dog2LastReadAt: null,
    });
    const messages: [string, string, number][] = [
      [JUNIPER, 'Hi Pretzel! Juniper loves fetch too. Barkhaven Dog Park this weekend?', 120],
      [APP_REVIEWER_UID, 'Yes! Saturday morning works for us.', 90],
      [JUNIPER, 'Great, see you by the big oak at 10.', 30],
    ];
    for (const [from, text, minutesAgo] of messages) {
      batch.set(db.collection(`matches/${matchId}/messages`).doc(), {
        text, fromUserId: from, senderId: from, isSystem: false, read: from === APP_REVIEWER_UID, createdAt: at(minutesAgo),
      });
    }
    batch.set(db.doc(`swipes/${JUNIPER}/decisions/${APP_REVIEWER_UID}`), { action: 'like', timestamp: at(200), targetUserId: APP_REVIEWER_UID, targetDogId: APP_REVIEWER_UID });
    batch.set(db.doc(`swipes/${APP_REVIEWER_UID}/decisions/${JUNIPER}`), { action: 'like', timestamp: at(180), targetUserId: JUNIPER, targetDogId: JUNIPER });
    await ifMissing(batch.commit());
  }

  // Posts and Pack Days expire, so keep live ones in town.
  const town = { city: APP_REVIEW_TOWN.city, state: APP_REVIEW_TOWN.state };
  const livePosts = (await db.collection('cityPosts').where('city', '==', town.city).get())
    .docs.filter((d) => (d.get('expiresAtMs') as number) > now + 3_600_000);
  // Each post is replaced on its own schedule (they expire at different times). One ID per hour,
  // so two sign-ins at once add one post, not two.
  const hour = Math.floor(now / 3_600_000);
  const post = (author: Dog, template: 'ask' | 'walk_buddy', text: string, place: string) =>
    livePosts.some((d) => d.get('authorUid') === author.uid && d.get('template') === template)
      ? null
      : ifMissing(db.doc(`cityPosts/appreview${template.replace('_', '')}${hour}`).create({
        authorUid: author.uid, authorDogName: author.name, ...town, template, text, place,
        claimed: false, createdAtMs: now, activityAtMs: now, expiresAtMs: postExpiresAtMs(template, now),
      }));
  await Promise.all([
    post(DOGS[1], 'walk_buddy', 'Evening sniff walk, slow pace. Small dogs welcome.', 'Barkhaven Dog Park'),
    post(DOGS[3], 'ask', 'Any dog-friendly cafés in Barkhaven with water bowls outside?', ''),
  ]);

  const upcoming = (await db.collection('packDays').where('city', '==', town.city).get())
    .docs.some((d) => d.get('status') === 'open' && (d.get('startsAtMs') as number) > now + 3_600_000);
  if (!upcoming) {
    const when = townTime(3, 10);
    // One ID per date (letters and digits only, web/lib/packDayPublic.ts), so two sign-ins at once add one.
    await ifMissing(db.doc(`packDays/appreviewPackDay${when.localDate.replace(/-/g, '')}`).create({
      hostUid: WAFFLES, hostDogName: 'Waffles', title: 'Morning Pack Walk', format: 'pack-walk',
      startsAtMs: when.ms, durationMinutes: 60, localDate: when.localDate, localTime: when.localTime,
      placeName: 'Barkhaven Dog Park', ...town,
      note: 'A friendly loop around the park. All sizes welcome, bring water.',
      capacity: 12, attendeeUids: [WAFFLES, MOCHI], foundingUids: [], status: 'open',
      official: false, foundingHost: false, reminderSent: false, createdAtMs: now,
    }));
  }
}
