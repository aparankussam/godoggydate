// mobile/lib/cityFeed.ts
// Client wiring for the city feed. Reads come straight from Firestore (live
// posts only: the query filters expiresAtMs > now); posting and closing a post
// go through callables, which run the content filter and the new-account check
// (firebase/functions/src/cityFeed.ts). Rules and merge logic: shared/cityFeed.ts.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query, startAfter, where } from 'firebase/firestore';
import type { QueryConstraint } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { checkContent, CONTENT_FILTER_MESSAGE } from '../../shared/contentFilter';
import {
  fillPage, mergeFeed, POST_TEMPLATE_KEYS, POSTS_PAGE_SIZE, toCityPost, validatePostFields, visibleAnswers,
} from '../../shared/cityFeed';
import type {
  CategoryCounts, CityPost, FeedItem, PostTemplate, RecommendCategory, ResponseCounts, ResponseKind,
} from '../../shared/cityFeed';
import type { PackDay } from '../../shared/packDay';
import { getFirebase } from './firebase';
import { listUpcomingPackDays, packDayErrorMessage } from './packDay';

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

/** The city's feed, newest first with Pack Days woven in. `blocked` hides those authors. */
export async function loadCityFeed(
  city: string,
  blocked: ReadonlySet<string>,
  nowMs: number = Date.now(),
): Promise<{ items: FeedItem[]; days: Map<string, PackDay> }> {
  const { db } = getFirebase();
  const here = city.trim().toLowerCase();
  const [days, posts, lost] = await Promise.all([
    listUpcomingPackDays(nowMs),
    getDocs(query(collection(db, 'cityPosts'), where('city', '==', city), where('expiresAtMs', '>', nowMs), limit(60))),
    loadLostAlerts(city, blocked, nowMs),
  ]);

  const items: FeedItem[] = lost.map((a) => ({ kind: 'lost', ...a }));
  const cityDays = new Map<string, PackDay>();
  for (const e of days) {
    if (e.city.trim().toLowerCase() === here) cityDays.set(e.id, e);
    if (e.city.trim().toLowerCase() === here) items.push({ kind: 'packday', id: e.id, authorUid: e.hostUid, sortMs: e.startsAtMs });
  }
  posts.docs.forEach((d) => {
    const p = d.data();
    items.push({
      kind: 'post', id: d.id, authorUid: String(p.authorUid ?? ''), sortMs: Number(p.createdAtMs ?? 0),
      template: p.template as PostTemplate, text: String(p.text ?? ''), place: String(p.place ?? ''), claimed: p.claimed === true,
      ...(typeof p.category === 'string' ? { category: p.category as RecommendCategory } : {}),
    });
  });
  return { items: mergeFeed(items, blocked), days: cityDays };
}

/** Returns an error message to show, or null when the post was created. */
export async function createCityPost(input: { template: PostTemplate; text: string; place: string; category?: RecommendCategory }): Promise<string | null> {
  const fields = validatePostFields(input);
  if (!fields.ok) return fields.message;
  if (!checkContent(fields.value.text).ok || !checkContent(fields.value.place).ok) return CONTENT_FILTER_MESSAGE;
  try {
    await callable<typeof fields.value, { postId: string }>('createCityPost')(fields.value);
    return null;
  } catch (error) {
    return packDayErrorMessage(error, 'We couldn’t post that. Check your connection and try again.');
  }
}

/** Author only: 'claim' marks a Free/Lend post as gone (it expires now), 'delete' removes it. */
export async function updateCityPost(postId: string, action: 'claim' | 'delete'): Promise<void> {
  await callable<{ postId: string; action: string }, { ok: boolean }>('updateCityPost')({ postId, action });
}

// ── Category pages (names match the web/iPhone twin of this file) ───────────────

function postsQuery(city: string, ...rest: QueryConstraint[]) {
  const { db } = getFirebase();
  return query(collection(db, 'cityPosts'), where('city', '==', city), ...rest);
}

/** Live and unseen post counts for the category tiles. Counts can't leave out
 *  blocked authors; `newest` (the text a tile shows) does. */
export async function loadCategoryCounts(
  city: string,
  seen: Partial<Record<PostTemplate, number>>,
  blocked: ReadonlySet<string>,
): Promise<CategoryCounts> {
  const count = async (...rest: QueryConstraint[]) => (await getCountFromServer(postsQuery(city, ...rest))).data().count;
  const live = where('expiresAtMs', '>', Date.now());
  const [all, rows] = await Promise.all([
    count(live),
    Promise.all(POST_TEMPLATE_KEYS.map(async (template) => {
      const mine = where('template', '==', template);
      const [liveCount, unseen] = await Promise.all([
        count(mine, live),
        count(mine, where('createdAtMs', '>', seen[template] ?? 0)),
      ]);
      const showsNewest = liveCount > 0 && (template === 'heads_up' || template === 'found_dog');
      const newest = showsNewest ? (await loadPostsPage({ city, template, blocked })).posts[0] : undefined;
      // The unseen query includes expired posts, so cap it at what is live.
      return [template, { count: liveCount, newCount: Math.min(unseen, liveCount), newest }] as const;
    })),
  ]);
  return { all, byTemplate: Object.fromEntries(rows) as CategoryCounts['byTemplate'] };
}

/** One page of a city's live posts, newest first. Pass `cursor` back for the
 *  next page; null means there is none. */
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

/** One post by id (expired or not), or null when it is gone. The caller checks blocks. */
export async function loadPost(postId: string): Promise<CityPost | null> {
  if (!postId || postId.includes('/')) return null; // ids arrive from links
  const { db } = getFirebase();
  const snap = await getDoc(doc(db, 'cityPosts', postId));
  return snap.exists() ? toCityPost(snap.id, snap.data()) : null;
}

/** This member's answer, plus the answers they are allowed to see by name.
 *  Each list query must match firestore.rules exactly or it is denied. */
export async function loadResponses(
  post: CityPost,
  uid: string,
  blocked: ReadonlySet<string>,
): Promise<{ mine: ResponseKind | null; names: Array<{ uid: string; kind: ResponseKind }> }> {
  const { db } = getFirebase();
  const answers = collection(db, 'cityPosts', post.id, 'cityResponses');
  const [own, ...lists] = await Promise.all([
    getDoc(doc(answers, uid)),
    getDocs(query(answers, where('visibility', '==', 'everyone'))),
    ...(post.authorUid === uid
      ? [getDocs(query(answers, where('postAuthorUid', '==', uid), where('visibility', '==', 'author')))]
      : []),
  ]);
  const names = lists.flatMap((list) => list.docs.map((d) => ({ uid: d.id, kind: d.data().kind as ResponseKind })));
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
