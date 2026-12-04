// mobile/lib/cityFeed.ts
// Client wiring for the city feed. Reads come straight from Firestore (page
// queries order by createdAtMs and filter expiry on the client; counts filter
// expiry in the query); posting, replying and closing go through callables, which
// run the content filter and the new-account check
// (firebase/functions/src/cityFeed.ts). Rules: shared/cityFeed.ts.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, collectionGroup, doc, getCountFromServer, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter, where } from 'firebase/firestore';
import type { QueryConstraint, Unsubscribe } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { checkContent, CONTENT_FILTER_MESSAGE } from '../../shared/contentFilter';
import {
  applyPostChanges, chatOther, fillPage, gridNewTotal, isPostLive, joinedActivity, markSeen, PICK_KINDS, POST_RESPONSES, POST_TEMPLATE_KEYS, POST_TEMPLATES,
  POSTS_PAGE_SIZE, subtractBlocked, subtractOwnUnseen, toChatMessage, toCityChat, toCityPost, toCityReply, updateRows, validateChatMessage,
  validatePostFields, validateReply, visibleAnswers, walkStartProblem,
} from '../../shared/cityFeed';
import type {
  CategoryCounts, ChatMessage, CityAnswer, CityChat, CityPost, CityReply, EndingAction, JoinedPost, PostTemplate, RecommendCategory,
  ResponseCounts, ResponseKind, SeenMap, SitterSwap, UpdateRow,
} from '../../shared/cityFeed';
import { getFirebase } from './firebase';
import { loadDogCards, packDayErrorMessage, type PackDayAttendee } from './packDay';
import { milesBetween } from './discover';
import { uploadCleanJpegAt } from './storage';

function callable<Req, Res>(name: string) {
  const { app } = getFirebase();
  return httpsCallable<Req, Res>(getFunctions(app, 'us-central1'), name);
}

export interface CityLostAlert { id: string; authorUid: string; sortMs: number; data: Record<string, unknown> }

/** The city's lost-dog alerts, newest first: the active ones, plus dogs found in
 *  the last day (data.status 'found'). Never throws. */
export async function loadLostAlerts(
  city: string,
  blocked: ReadonlySet<string>,
  nowMs: number = Date.now(),
): Promise<CityLostAlert[]> {
  const { db } = getFirebase();
  // Written by the lost-dog alert feature; absent or unreadable means no alerts.
  const lost = await getDocs(query(collection(db, 'lostAlerts'), where('city', '==', city), limit(20))).catch(() => null);
  const alerts: CityLostAlert[] = [];
  lost?.docs.forEach((d) => {
    const a = d.data();
    const live = a.status !== 'found' && a.status !== 'resolved' && !(typeof a.expiresAtMs === 'number' && a.expiresAtMs <= nowMs);
    // A dog found in the last day stays up as "home", so neighbors see the loop close.
    const foundAt = a.foundAt as { toMillis?: () => number } | undefined;
    const foundMs = typeof foundAt?.toMillis === 'function' ? foundAt.toMillis() : 0;
    const recentlyFound = a.status === 'found' && foundMs > 0 && nowMs - foundMs < 24 * 60 * 60 * 1000;
    if (live || recentlyFound) {
      // Alerts are written with ownerId and a server createdAt Timestamp; reading
      // createdAtMs/authorUid here sorted every alert as 1970 and hid it from blocks.
      const created = a.createdAt as { toMillis?: () => number } | undefined;
      const sortMs = typeof created?.toMillis === 'function' ? created.toMillis() : Number(a.createdAtMs ?? 0);
      alerts.push({ id: d.id, authorUid: String(a.ownerId ?? a.authorUid ?? ''), sortMs, data: { ...a, createdAtMs: sortMs } });
    }
  });
  return alerts.filter((a) => !blocked.has(a.authorUid)).sort((a, b) => b.sortMs - a.sortMs);
}

/** Returns an error message to show, or null when the post was created. */
export async function createCityPost(input: {
  template: PostTemplate; text: string; place: string; category?: RecommendCategory;
  /** Walkies: the start, with the poster's wall-clock day ('YYYY-MM-DD') and time ('HH:MM'). */
  startsAtMs?: number; localDate?: string; localTime?: string;
  swap?: SitterSwap;
  /** From uploadPostPhoto; Up for Grabs and Found a Dog only. */
  photoUrl?: string;
}): Promise<string | null> {
  const fields = validatePostFields(input);
  if (!fields.ok) return fields.message;
  // A time that passed while the form was open is refused, never moved to tomorrow.
  const late = fields.value.startsAtMs ? walkStartProblem(fields.value.startsAtMs, Date.now()) : null;
  if (late) return late;
  if (!checkContent(fields.value.text).ok || !checkContent(fields.value.place).ok) return CONTENT_FILTER_MESSAGE;
  const payload = { ...fields.value, ...(input.photoUrl ? { photoUrl: input.photoUrl } : {}) };
  try {
    await callable<typeof payload, { postId: string }>('createCityPost')(payload);
    return null;
  } catch (error) {
    return packDayErrorMessage(error, 'We couldn’t post that. Check your connection and try again.');
  }
}

/** Uploads a post photo to cityPosts/{uid}/, metadata removed (see uploadCleanJpegAt). */
export function uploadPostPhoto(uid: string, uri: string): Promise<string> {
  return uploadCleanJpegAt(`cityPosts/${uid}/${Date.now()}.jpg`, uri);
}

/** Author only: closes the post with an outcome, or deletes it. */
export async function updateCityPost(postId: string, action: EndingAction, chatId?: string): Promise<void> {
  await callable<{ postId: string; action: string; chatId?: string }, { ok: boolean }>('updateCityPost')(
    { postId, action, ...(chatId ? { chatId } : {}) });
}

/** Returns an error message to show, or null when the reply was posted. */
export async function replyCityPost(postId: string, text: string): Promise<string | null> {
  const checked = validateReply(text);
  if (!checked.ok) return checked.message;
  if (!checkContent(checked.value).ok) return CONTENT_FILTER_MESSAGE;
  try {
    await callable<{ postId: string; text: string }, unknown>('replyCityPost')({ postId, text: checked.value });
    return null;
  } catch (error) {
    return packDayErrorMessage(error, 'We couldn’t send your reply. Check your connection and try again.');
  }
}

/** "We go to [place]": one of the member's own tagged places, as a public reply on
 *  a Sniff Spots request. Returns an error message to show, or null when posted. */
export async function replyWithSpot(postId: string, placeId: string): Promise<string | null> {
  try {
    await callable<{ postId: string; placeId: string }, unknown>('replyCityPost')({ postId, placeId });
    return null;
  } catch (error) {
    return packDayErrorMessage(error, 'We couldn’t send your answer. Check your connection and try again.');
  }
}

/** Poster only. Returns an error message to show, or null on success. */
export async function removeCityReply(postId: string, replyId: string): Promise<string | null> {
  try {
    await callable<{ postId: string; replyId: string }, { ok: boolean }>('removeCityReply')({ postId, replyId });
    return null;
  } catch (error) {
    return packDayErrorMessage(error, 'We couldn’t remove that reply. Check your connection and try again.');
  }
}

// ── Category pages (names match the web/iPhone twin of this file) ───────────────

function postsQuery(city: string, ...rest: QueryConstraint[]) {
  const { db } = getFirebase();
  return query(collection(db, 'cityPosts'), where('city', '==', city), ...rest);
}

/** The soonest open walk that hasn't started yet, for the Walkies tile. */
async function loadNextWalk(city: string, blocked: ReadonlySet<string>): Promise<CityPost | undefined> {
  const now = Date.now();
  // A few, not one: the soonest may be cancelled or by a blocked member.
  const snap = await getDocs(postsQuery(
    city, where('template', '==', 'walk_buddy'), where('startsAtMs', '>=', now), orderBy('startsAtMs', 'asc'), limit(10),
  ));
  return snap.docs.map((d) => toCityPost(d.id, d.data()))
    .find((p) => !p.closedAtMs && isPostLive(p, now) && !blocked.has(p.authorUid));
}

/** Live and unseen post counts for the category tiles, without blocked authors. */
export async function loadCategoryCounts(
  city: string,
  uid: string,
  seen: Partial<Record<PostTemplate, number>>,
  blocked: ReadonlySet<string>,
): Promise<CategoryCounts> {
  const count = async (...rest: QueryConstraint[]) => (await getCountFromServer(postsQuery(city, ...rest))).data().count;
  const live = where('expiresAtMs', '>', Date.now());
  const [all, own, rows] = await Promise.all([
    count(live),
    getDocs(postsQuery(city, where('authorUid', '==', uid))),
    Promise.all(POST_TEMPLATE_KEYS.map(async (template) => {
      const mine = where('template', '==', template);
      const [liveCount, unseen] = await Promise.all([
        count(mine, live),
        count(mine, where('createdAtMs', '>', seen[template] ?? 0)),
      ]);
      const showsNewest = liveCount > 0 && (template === 'heads_up' || template === 'found_dog');
      // A page also holds recently closed posts; a tile only quotes a live one.
      const newest = showsNewest
        ? (await loadPostsPage({ city, template, blocked })).posts.find((p) => isPostLive(p, Date.now()) && !p.closedAtMs)
        : template === 'walk_buddy' && liveCount > 0 ? await loadNextWalk(city, blocked) : undefined;
      // The unseen query includes expired posts, so cap it at what is live.
      return [template, { count: liveCount, newCount: Math.min(unseen, liveCount), newest }] as const;
    })),
  ]);
  const counts = subtractOwnUnseen(
    { all, byTemplate: Object.fromEntries(rows) as CategoryCounts['byTemplate'] },
    own.docs.map((d) => toCityPost(d.id, d.data())), seen, Date.now(),
  );
  if (blocked.size === 0) return counts;
  // Count queries can't exclude authors, so fetch blocked members' posts (30 per `in`) and subtract.
  const ids = [...blocked];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
  const snaps = await Promise.all(chunks.map((chunk) => getDocs(postsQuery(city, where('authorUid', 'in', chunk)))));
  const hidden = snaps.flatMap((snap) => snap.docs.map((d) => toCityPost(d.id, d.data())));
  return subtractBlocked(counts, hidden, seen, Date.now());
}

/** New posts across every tile since each was last opened (the Pack Days
 *  link to the Neighbarkhood); 0 when the counts can't be read. */
export async function loadNewActivityCount(city: string, uid: string, blocked: ReadonlySet<string>): Promise<number> {
  try {
    const counts = await loadCategoryCounts(city, uid, await readSeen(), blocked);
    return gridNewTotal(counts);
  } catch {
    return 0;
  }
}

/** One page of a city's shown posts (one category, or all), newest posted first. Pass `cursor` back for the next page; null means there is none. */
export async function loadPostsPage(input: {
  city: string; template?: PostTemplate; blocked: ReadonlySet<string>; cursor?: unknown;
}): Promise<{ posts: CityPost[]; cursor: unknown | null }> {
  return fillPage<unknown>(
    async (after) => {
      const snap = await getDocs(postsQuery(
        input.city,
        ...(input.template ? [where('template', '==', input.template)] : []),
        orderBy('createdAtMs', 'desc'),
        ...(after ? [startAfter(after)] : []),
        limit(POSTS_PAGE_SIZE),
      ));
      return {
        posts: snap.docs.map((d) => toCityPost(d.id, d.data())),
        cursor: snap.docs.length === POSTS_PAGE_SIZE ? snap.docs[snap.docs.length - 1] : null,
      };
    },
    input.blocked,
    Date.now(),
    input.cursor ?? null,
  );
}

/** Every shown post of one category, for the tabs that need complete counts. */
export async function loadAllOfType(city: string, template: PostTemplate, blocked: ReadonlySet<string>): Promise<CityPost[]> {
  const posts: CityPost[] = [];
  let cursor: unknown | null = null;
  // shortcut: reads every page, fine while walks expire daily and swaps weekly.
  do {
    const page: { posts: CityPost[]; cursor: unknown | null } = await loadPostsPage({ city, template, blocked, cursor });
    posts.push(...page.posts);
    cursor = page.cursor;
  } while (cursor);
  return posts;
}

/** One post by id (expired or not; past ones for their author only), or null
 *  when it is gone. The caller checks blocks. */
export async function loadPost(postId: string): Promise<CityPost | null> {
  if (!postId || postId.includes('/')) return null; // ids arrive from links
  const { db } = getFirebase();
  const snap = await getDoc(doc(db, 'cityPosts', postId));
  if (snap.exists()) return toCityPost(snap.id, snap.data());
  // Anyone but the author is refused, as is a read of a post that doesn't exist.
  const past = await getDoc(doc(db, 'cityPastPosts', postId)).catch((error) => {
    if ((error as { code?: string }).code === 'permission-denied') return null;
    throw error;
  });
  return past?.exists() ? toCityPost(past.id, past.data()) : null;
}

/** A post's replies, oldest first, without blocked members. */
export async function loadReplies(postId: string, blocked: ReadonlySet<string>, past?: boolean): Promise<CityReply[]> {
  const { db } = getFirebase();
  const replies = collection(db, past ? 'cityPastPosts' : 'cityPosts', postId, 'cityReplies');
  const snap = await getDocs(query(replies, orderBy('createdAtMs', 'asc'), limit(100)));
  return visibleAnswers(snap.docs.map((d) => toCityReply(d.id, d.data())), blocked);
}

/** All of this member's posts, past ones included; splitOwnPosts sorts them. */
export async function loadOwnPosts(uid: string): Promise<CityPost[]> {
  const { db } = getFirebase();
  const mine = (name: string) => getDocs(query(collection(db, name), where('authorUid', '==', uid)));
  const [current, past] = await Promise.all([
    mine('cityPosts'),
    // Past only adds to the list: without it the rest still shows.
    mine('cityPastPosts').then((snap) => snap.docs).catch((error) => {
      console.warn('Failed to load past posts:', error);
      return [];
    }),
  ]);
  return [...current.docs, ...past].map((d) => toCityPost(d.id, d.data()));
}

/** Neighbors' live posts in the city (one category, or all), for that heading. */
export async function loadNeighborCount(
  city: string, uid: string, blocked: ReadonlySet<string>, template?: PostTemplate,
): Promise<number> {
  const now = Date.now();
  const only = template ? [where('template', '==', template)] : [];
  // Count queries can't exclude authors, so fetch these members' posts (30 per `in`) and subtract.
  const left = [uid, ...Array.from(blocked)];
  const chunks: string[][] = [];
  for (let i = 0; i < left.length; i += 30) chunks.push(left.slice(i, i + 30));
  const [all, ...hidden] = await Promise.all([
    getCountFromServer(postsQuery(city, ...only, where('expiresAtMs', '>', now))),
    ...chunks.map((chunk) => getDocs(postsQuery(city, where('authorUid', 'in', chunk)))),
  ]);
  const mineOrBlocked = hidden.flatMap((snap) => snap.docs.map((d) => toCityPost(d.id, d.data())))
    .filter((p) => isPostLive(p, now) && (!template || p.template === template));
  return Math.max(0, all.data().count - mineOrBlocked.length);
}

/** This member's live posts, and other members' open posts they answered
 *  (cheers aside) or replied to, latest activity first; and their private chats,
 *  latest message first. */
export async function loadMine(
  uid: string,
  blocked: ReadonlySet<string>,
): Promise<{ posts: CityPost[]; joined: JoinedPost[]; chats: CityChat[] }> {
  const { db } = getFirebase();
  // Both must match the collection-group rules in firestore.rules exactly.
  const newestOwn = (group: string, max: number) =>
    getDocs(query(collectionGroup(db, group), where('uid', '==', uid), orderBy('createdAtMs', 'desc'), limit(max)))
      .then((snap) => snap.docs.flatMap((d) => {
        const postId = d.ref.parent.parent?.id;
        return postId ? [{ postId, kind: d.data().kind as ResponseKind, createdAtMs: Number(d.data().createdAtMs ?? 0) }] : [];
      }));
  const [own, answers, replies, chats] = await Promise.all([
    getDocs(query(collection(db, 'cityPosts'), where('authorUid', '==', uid))),
    // shortcut: newest 50 answers and 100 replies, ended posts included; page them once a member can pass that.
    newestOwn('cityResponses', 50),
    // Replies only add to "You're in", so My Barks still loads without them.
    newestOwn('cityReplies', 100).catch(() => []),
    // shortcut: 50 chats is far past a week of picks (10 a day, removed after 7 days).
    getDocs(query(collection(db, 'cityChats'), where('memberUids', 'array-contains', uid), limit(50))),
  ]);
  const ownIds = new Set(own.docs.map((d) => d.id));
  const joined = await Promise.all([...joinedActivity(answers, replies)]
    .filter(([postId]) => !ownIds.has(postId))
    .map(async ([postId, activity]) => {
      const post = await loadPost(postId);
      const open = post && POST_TEMPLATES[post.template] && isPostLive(post, Date.now()) && !post.closedAtMs;
      return open && !blocked.has(post.authorUid) ? { ...activity, post } : null;
    }));
  return {
    posts: own.docs.map((d) => toCityPost(d.id, d.data()))
      .filter((p) => POST_TEMPLATES[p.template] && isPostLive(p, Date.now()) && !p.closedAtMs)
      .sort((a, b) => b.activityAtMs - a.activityAtMs),
    joined: joined.filter((j) => j !== null).sort((a, b) => b.post.activityAtMs - a.post.activityAtMs),
    chats: chats.docs.map((d) => toCityChat(d.id, d.data()))
      .filter((c) => POST_TEMPLATES[c.template] && c.expiresAtMs > Date.now() && !blocked.has(chatOther(c, uid).uid))
      .sort((a, b) => (b.lastMessage?.createdAtMs ?? b.pickedAtMs) - (a.lastMessage?.createdAtMs ?? a.pickedAtMs)),
  };
}

/** My Barks' rows for what loadMine read, newest first; newLines picks what is new. */
export async function updatesFor(
  uid: string, blocked: ReadonlySet<string>, mine: Awaited<ReturnType<typeof loadMine>>, seenAtMs: number, seen: SeenMap,
): Promise<UpdateRow[]> {
  const answered = mine.posts.filter((p) =>
    POST_RESPONSES[p.template].some((r) => r.visibility !== 'none' && (p.responseCounts[r.kind] ?? 0) > 0));
  const answers = new Map<string, CityAnswer[]>(await Promise.all(
    answered.map(async (p) => [p.id, await readNamedAnswers(p, uid)] as const),
  ));
  return updateRows({ uid, posts: mine.posts, answers, joined: mine.joined, chats: mine.chats, blocked, seenAtMs, seen, nowMs: Date.now() });
}

export async function loadUpdates(uid: string, blocked: ReadonlySet<string>, seenAtMs: number, seen: SeenMap): Promise<UpdateRow[]> {
  return updatesFor(uid, blocked, await loadMine(uid, blocked), seenAtMs, seen);
}

// Lets a screen that changed a post update the lists already on screen.
type PostListener = (id: string, post: CityPost | null) => void;
const postListeners = new Set<PostListener>();

/** `post` null means it is gone. */
export function emitPostChanged(id: string, post: CityPost | null): void {
  postListeners.forEach((fn) => fn(id, post));
}

/** Returns the unsubscribe function. */
export function onPostChanged(fn: PostListener): () => void {
  postListeners.add(fn);
  return () => { postListeners.delete(fn); };
}

/** Start before a read. `apply` puts any saves made since over what it returned,
 *  so an overlapping read can't restore an older post. Call `stop` afterwards. */
export function trackPostChanges(): { apply: (posts: CityPost[]) => CityPost[]; stop: () => void } {
  const changes = new Map<string, CityPost | null>();
  const stop = onPostChanged((id, post) => { changes.set(id, post); });
  return { apply: (posts) => applyPostChanges(posts, changes), stop };
}

/** The answers this member may see by name on a post.
 *  Each list query must match firestore.rules exactly or it is denied. */
async function readNamedAnswers(post: CityPost, uid: string) {
  const { db } = getFirebase();
  const ref = collection(db, 'cityPosts', post.id, 'cityResponses');
  const lists = await Promise.all([
    getDocs(query(ref, where('visibility', '==', 'everyone'))),
    ...(post.authorUid === uid
      ? [getDocs(query(ref, where('postAuthorUid', '==', uid), where('visibility', '==', 'author')))]
      : []),
  ]);
  const answers: CityAnswer[] = lists.flatMap((list) => list.docs.map((d) => (
    { uid: d.id, kind: d.data().kind as ResponseKind, createdAtMs: Number(d.data().createdAtMs ?? 0) })));
  return answers;
}

/** This member's answer, plus the answers they are allowed to see by name. */
export async function loadResponses(
  post: CityPost,
  uid: string,
  blocked: ReadonlySet<string>,
): Promise<{ mine: ResponseKind | null; names: Array<{ uid: string; kind: ResponseKind }> }> {
  const { db } = getFirebase();
  const [own, answers] = await Promise.all([
    getDoc(doc(db, 'cityPosts', post.id, 'cityResponses', uid)),
    readNamedAnswers(post, uid),
  ]);
  const names = answers.map((a) => ({ uid: a.uid, kind: a.kind }));
  return { mine: (own.data()?.kind as ResponseKind | undefined) ?? null, names: visibleAnswers(names, blocked) };
}

/** Sets, replaces or (null) removes this member's answer. Returns an error
 *  message to show, or null on success. */
export async function respondCityPost(postId: string, kind: ResponseKind | null): Promise<string | null> {
  try {
    await callable<{ postId: string; kind: ResponseKind | null }, { counts: ResponseCounts }>('respondCityPost')({ postId, kind });
    return null;
  } catch (error) {
    return packDayErrorMessage(error, 'We couldn’t save your answer. Check your connection and try again.');
  }
}

// When this device last opened each category, for the tiles' "new" counts.
const SEEN_KEY = 'neighbarkhood.seen';

export async function readSeen(): Promise<Partial<Record<PostTemplate, number>>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(SEEN_KEY)) ?? '{}') ?? {};
  } catch {
    return {}; // unreadable storage: everything counts as new
  }
}

// One write at a time: "All" marks every template at once, and parallel
// read-then-write calls would keep only the last one.
let seenWrite: Promise<void> = Promise.resolve();

export function markCategorySeen(template: PostTemplate): void {
  seenWrite = seenWrite
    .then(async () => AsyncStorage.setItem(SEEN_KEY, JSON.stringify({ ...(await readSeen()), [template]: Date.now() })))
    .catch(() => {});
}

// When this device last opened the old Updates screen: anything older is read.
const UPDATES_SEEN_KEY = 'neighbarkhood.updatesSeen';

export async function readUpdatesSeen(): Promise<number> {
  try {
    return Number(await AsyncStorage.getItem(UPDATES_SEEN_KEY)) || 0;
  } catch {
    return 0; // unreadable storage: everything is unread
  }
}

// When this device last opened each post or chat. Not SEEN_KEY, which holds categories.
const TARGET_SEEN_KEY = 'neighbarkhood.targetSeen';

async function storedSeenMap(): Promise<SeenMap> {
  try {
    return JSON.parse((await AsyncStorage.getItem(TARGET_SEEN_KEY)) ?? '{}') ?? {};
  } catch {
    return {}; // unreadable storage: only the Updates baseline counts
  }
}

// One write at a time, and reads wait for it: leaving a post and counting overlap.
let targetWrite: Promise<void> = Promise.resolve();

export async function readSeenMap(): Promise<SeenMap> {
  await targetWrite;
  return storedSeenMap();
}

export function markTargetSeen(id: string, atMs: number = Date.now()): void {
  if (!id) return;
  targetWrite = targetWrite
    .then(async () => AsyncStorage.setItem(TARGET_SEEN_KEY, JSON.stringify(markSeen(await storedSeenMap(), id, atMs))))
    .catch(() => {}); // a full disk leaves the line "new"
}

// ── Picks and private chats ─────────────────────────────────────────────────────

/** Poster only: picks who gets the post, which opens (or returns) their private chat. */
export async function pickCityPost(postId: string, pickedUid: string): Promise<{ chatId: string } | { error: string }> {
  try {
    const result = await callable<{ postId: string; uid: string }, { chatId: string }>('pickCityPost')({ postId, uid: pickedUid });
    return { chatId: result.data.chatId };
  } catch (error) {
    return { error: packDayErrorMessage(error, 'We couldn’t make that pick. Check your connection and try again.') };
  }
}

/** Returns an error message to show, or null when the message was sent. */
export async function sendCityChat(chatId: string, text: string): Promise<string | null> {
  const checked = validateChatMessage(text);
  if (!checked.ok) return checked.message;
  if (!checkContent(checked.value).ok) return CONTENT_FILTER_MESSAGE;
  try {
    await callable<{ chatId: string; text: string }, unknown>('sendCityChat')({ chatId, text: checked.value });
    return null;
  } catch (error) {
    return packDayErrorMessage(error, 'We couldn’t send that. Check your connection and try again.');
  }
}

/** Who the poster can pick: everyone asking, newest reply first, then by name. */
export async function loadPickCandidates(
  post: CityPost,
  uid: string,
  blocked: ReadonlySet<string>,
): Promise<Array<{ uid: string; dog?: PackDayAttendee; miles: number | null; reply?: CityReply }>> {
  const kind = PICK_KINDS[post.template];
  if (!kind) return [];
  const [{ names }, replies] = await Promise.all([loadResponses(post, uid, blocked), loadReplies(post.id, blocked)]);
  const asking = names.filter((n) => n.kind === kind).map((n) => n.uid);
  const dogs = await loadDogCards([uid, ...asking]);
  const own = dogs.find((d) => d.uid === uid);
  return asking
    .map((id) => {
      const dog = dogs.find((d) => d.uid === id);
      const miles = own && dog ? milesBetween(own.profile, dog.profile) : -1;
      // Replies come oldest first.
      const reply = replies.filter((r) => r.uid === id).pop();
      return { uid: id, dog, miles: miles < 0 ? null : miles, reply };
    })
    .sort((a, b) => (b.reply?.createdAtMs ?? 0) - (a.reply?.createdAtMs ?? 0)
      || (a.dog?.name ?? '').localeCompare(b.dog?.name ?? ''));
}

/** One chat, or null when it is gone or unreadable. */
export async function loadChat(chatId: string): Promise<CityChat | null> {
  if (!chatId || chatId.includes('/')) return null; // ids arrive from links
  const { db } = getFirebase();
  const snap = await getDoc(doc(db, 'cityChats', chatId)).catch(() => null);
  return snap?.exists() ? toCityChat(snap.id, snap.data()) : null;
}

/** Live chat doc; null when it is gone or not this member's. */
export function subscribeChat(
  chatId: string,
  onChat: (chat: CityChat | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  if (!chatId || chatId.includes('/')) {
    onChat(null);
    return () => {};
  }
  const { db } = getFirebase();
  return onSnapshot(
    doc(db, 'cityChats', chatId),
    // So the server confirming a doc the cache lacked still reaches us.
    { includeMetadataChanges: true },
    (snap) => {
      if (snap.metadata.fromCache && !snap.exists()) return; // missing from the cache alone isn't gone
      onChat(snap.exists() ? toCityChat(snap.id, snap.data()) : null);
    },
    // The rules deny a read of a chat that was deleted, the same as someone else's.
    (error) => (error.code === 'permission-denied' ? onChat(null) : onError(error)),
  );
}

/** The newest 200 messages, oldest first. */
export function subscribeChatMessages(
  chatId: string,
  onMessages: (messages: ChatMessage[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  if (!chatId || chatId.includes('/')) return () => {};
  const { db } = getFirebase();
  return onSnapshot(
    query(collection(db, 'cityChats', chatId, 'messages'), orderBy('createdAtMs', 'desc'), limit(200)),
    (snap) => onMessages(snap.docs.map((d) => toChatMessage(d.id, d.data())).reverse()),
    onError,
  );
}

// Whether this device has shown a chat's meet-up tip.
const CHAT_TIP_KEY = 'neighbarkhood.chatTip.';

export async function readChatTipSeen(chatId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(CHAT_TIP_KEY + chatId)) !== null;
  } catch {
    return false; // unreadable storage: the tip shows again
  }
}

export function markChatTipSeen(chatId: string): void {
  void AsyncStorage.setItem(CHAT_TIP_KEY + chatId, '1').catch(() => {});
}
