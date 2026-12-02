// The Neigh-barks list: neighbors' posts, on the home under any pinned safety
// posts, and in each category with a way to your own. The rows come from
// shared/cityFeedGroups.ts.

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Glyph, Heading, Paper, PaperButton, type } from '../pack/kit';
import PostCard from './PostCard';
import type { usePostPages } from './usePostPages';
import { loadNeighborCount, loadOwnPosts, loadPostsPage, onPostChanged, trackPostChanges } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { applyPostChanges, isPostLive, PINNED_TEMPLATES, pinnedSafety, sortForList } from '../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../shared/cityFeed';
import { neighborRows, type FeedGrouping, type NeighborRow } from '../../../shared/cityFeedGroups';

/** What a list needs besides neighbors' pages: the home's pinned safety posts, or
 *  a category's own live posts. */
interface Extra { posts: CityPost[]; dogs: PackDayAttendee[]; blocked: Set<string> }

async function loadPinned(city: string, uid: string): Promise<Extra> {
  const blocked = await getBlockedUserIds(uid);
  const leftOut = new Set([...blocked, uid]);
  // By type, so an older warning is not lost behind the first page.
  const pages = await Promise.all(PINNED_TEMPLATES.map((template) => loadPostsPage({ city, template, blocked: leftOut })));
  const posts = pinnedSafety(pages.flatMap((p) => p.posts), uid, blocked, Date.now());
  return { posts, blocked, dogs: await loadDogCards([...new Set(posts.map((p) => p.authorUid))]) };
}

/** Neighbors' live posts this list can show, by query. */
async function countNeighbors(city: string, uid: string, home: boolean, template?: PostTemplate): Promise<number> {
  const blocked = await getBlockedUserIds(uid);
  if (!home) return loadNeighborCount(city, uid, blocked, template);
  // The home lists safety posts only when pinned.
  const [all, ...skipped] = await Promise.all(
    [undefined, ...PINNED_TEMPLATES].map((t) => loadNeighborCount(city, uid, blocked, t)),
  );
  return Math.max(0, skipped.reduce((n, s) => n - s, all));
}

/** One Neigh-barks list. `list` holds neighbors' pages, from usePostPages with excludeOwn. */
export function useNeighbors({ uid, city, home, template, grouping, list, all, reloadKey }: {
  uid: string | undefined;
  /** undefined: nothing to read. */
  city: string | undefined;
  /** The home: safety posts pinned on top, closed posts left out. */
  home?: boolean;
  /** undefined: every category. */
  template?: PostTemplate;
  grouping?: FeedGrouping;
  list: ReturnType<typeof usePostPages>['list'];
  /** "See all" was tapped. */
  all: boolean;
  /** Changes to read again. */
  reloadKey: string | number;
}) {
  const [extra, setExtra] = useState<Extra | null>(null);
  const [failed, setFailed] = useState(false);
  const [count, setCount] = useState<number>();

  useEffect(() => onPostChanged((id, post) => {
    setExtra((e) => e && { ...e, posts: applyPostChanges(e.posts, new Map([[id, post]])) });
  }), []);

  // Another member or category: nothing on screen carries over.
  useEffect(() => { setExtra(null); setCount(undefined); }, [uid, city, template]);

  // On focus, so a post made, closed or blocked elsewhere shows on the way back.
  useFocusEffect(useCallback(() => {
    if (!uid || !city) return undefined;
    let active = true; // a reload makes this read stale
    setFailed(false);
    const saved = trackPostChanges();
    void (async () => {
      try {
        const next = home
          ? await loadPinned(city, uid)
          : { posts: await loadOwnPosts(uid), dogs: [], blocked: new Set<string>() };
        if (active) setExtra({ ...next, posts: saved.apply(next.posts) });
      } catch (error) {
        console.warn('Failed to load posts:', error);
        if (active) setFailed(true);
      } finally {
        saved.stop();
      }
    })();
    // On its own: without it "See all" has no number.
    countNeighbors(city, uid, !!home, template)
      .then((n) => { if (active) setCount(n); })
      .catch((error) => console.warn('Failed to count posts:', error));
    return () => { active = false; };
  }, [uid, city, home, template, reloadKey]));

  const now = Date.now();
  const blocked = list?.blocked ?? extra?.blocked ?? new Set<string>();
  // If the pinned read fails, safety posts list with the rest instead of vanishing.
  const skip = home && !(failed && !extra) ? PINNED_TEMPLATES : [];
  const pinned = home && extra && uid ? pinnedSafety(extra.posts, uid, blocked, now) : [];
  // Blocked authors are left out here too. The home waits for its pinned posts
  // (or their failure), so it never calls a street with a warning quiet.
  const theirs = list && (!home || extra || failed)
    ? sortForList(template ?? 'all', list.posts.filter((p) => !list.blocked.has(p.authorUid) && p.authorUid !== uid), now)
    : null;
  const loaded = theirs?.filter((p) => !skip.includes(p.template) && !(home && p.closedAtMs > 0)).length ?? 0;
  const { rows, short } = neighborRows({
    theirs, pinned, count: count === undefined ? undefined : Math.max(count, loaded),
    hasMore: !!list?.cursor, all, hideClosed: !!home, skip, grouping, nowMs: now,
  });
  const ownLive = home || !extra ? 0
    : extra.posts.filter((p) => (!template || p.template === template) && isPostLive(p, now) && !p.closedAtMs).length;
  // Without the pinned posts the home can't claim nothing is up.
  const shown = home && failed && !extra ? rows.filter((r) => r.kind !== 'quiet') : rows;
  return { rows: shown, short, failed, loading: !theirs, ownLive, blocked, dogs: [...(extra?.dogs ?? []), ...(list?.dogs ?? [])] };
}

export function NeighborRowView({ row, feed, uid, compact, quiet, onSeeAll, reload }: {
  row: NeighborRow;
  feed: ReturnType<typeof useNeighbors>;
  uid: string;
  compact?: boolean;
  /** What stands there when no neighbor has anything up. */
  quiet: ReactNode;
  onSeeAll: () => void;
  reload: () => void;
}) {
  if (row.kind === 'sub') return <Heading size={19} style={styles.block}>{row.title}</Heading>;
  if (row.kind === 'quiet') return <Paper style={styles.quiet}><Heading size={22}>Be the first to bark</Heading>{quiet}</Paper>;
  if (row.kind === 'seeAll') {
    return <PaperButton small label={row.count ? `See all ${row.count}` : 'See all'} onPress={onSeeAll} style={styles.block} />;
  }
  return (
    <PostCard
      post={row.post} uid={uid} blocked={feed.blocked} compact={compact}
      dog={feed.dogs.find((d) => d.uid === row.post.authorUid)}
      // A changed post arrives through onPostChanged.
      onChanged={(updated) => { if (!updated) reload(); }}
    />
  );
}

/** "You have N posts here", the way from a category to your own. */
export function OwnPostsRow({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Pressable onPress={() => router.push('/pack/mine')} accessibilityRole="button" style={({ pressed }) => [styles.block, pressed && styles.pressed]}>
      <Paper style={styles.own}>
        <Text style={[type.strong, styles.grow]}>{`You have ${count} ${count === 1 ? 'post' : 'posts'} here`}</Text>
        <Glyph name="chevron-right" size={20} />
      </Paper>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 14 },
  quiet: { gap: 10, marginBottom: 14 },
  own: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.85 },
});
