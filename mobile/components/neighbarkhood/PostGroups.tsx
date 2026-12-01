// A Neighbarkhood list as two groups: yours (with Past under it), then
// neighbors'. The rows come from shared/cityFeedGroups.ts; the front screen and
// each category draw them with FeedRowView.

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors } from '../../constants/theme';
import { Glyph, Heading, Paper, PaperButton, type } from '../pack/kit';
import PostCard from './PostCard';
import type { usePostPages } from './usePostPages';
import { loadNeighborCount, loadOwnPosts, onPostChanged, trackPostChanges } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { applyPostChanges, sortForList, splitOwnPosts } from '../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../shared/cityFeed';
import { buildFeedRows, feedNoun, type FeedGrouping, type FeedOpen, type FeedRow } from '../../../shared/cityFeedGroups';

/** The rows of one list. `list` holds neighbors' pages, from usePostPages with excludeOwn. */
export function useFeed({ uid, city, template, grouping, list, open, reloadKey }: {
  uid: string | undefined;
  /** undefined: nothing to read. */
  city: string | undefined;
  /** undefined: every category. */
  template?: PostTemplate;
  grouping?: FeedGrouping;
  list: ReturnType<typeof usePostPages>['list'];
  open: FeedOpen;
  /** Changes to read again. */
  reloadKey: string | number;
}) {
  const [own, setOwn] = useState<{ posts: CityPost[]; dogs: PackDayAttendee[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [count, setCount] = useState<number>();

  useEffect(() => onPostChanged((id, post) => {
    setOwn((o) => o && { ...o, posts: applyPostChanges(o.posts, new Map([[id, post]])) });
  }), []);

  // Another member or category: nothing on screen carries over.
  useEffect(() => { setOwn(null); setCount(undefined); }, [uid, city, template]);

  // On focus, so a post made, closed or blocked elsewhere shows on the way back.
  useFocusEffect(useCallback(() => {
    if (!uid || !city) return undefined;
    let active = true; // a reload makes this read stale
    setFailed(false);
    const saved = trackPostChanges();
    void (async () => {
      try {
        const [posts, dogs] = await Promise.all([loadOwnPosts(uid), loadDogCards([uid])]);
        if (active) setOwn({ posts: saved.apply(posts), dogs });
      } catch (error) {
        console.warn('Failed to load your posts:', error);
        if (active) setFailed(true);
      } finally {
        saved.stop();
      }
    })();
    // On its own: without it the heading counts what has loaded.
    getBlockedUserIds(uid)
      .then((blocked) => loadNeighborCount(city, uid, blocked, template))
      .then((n) => { if (active) setCount(n); })
      .catch((error) => console.warn('Failed to count posts:', error));
    return () => { active = false; };
  }, [uid, city, template, reloadKey]));

  const now = Date.now();
  const kind = template ?? 'all';
  const mine = own && splitOwnPosts(own.posts.filter((p) => !template || p.template === template), now);
  // Blocked authors are left out here too, so no heading stands over nothing.
  const theirs = list && sortForList(kind, list.posts.filter((p) => !list.blocked.has(p.authorUid) && p.authorUid !== uid), now);
  const rows = buildFeedRows({
    noun: feedNoun(kind),
    mine: mine && { posts: sortForList(kind, mine.posts, now), past: mine.past },
    theirs,
    theirCount: count,
    hasMore: !!list?.cursor,
    open,
    grouping,
    nowMs: now,
  });
  return {
    rows, failed,
    loadingOwn: !own && !failed,
    loadingTheirs: !theirs,
    blocked: list?.blocked ?? new Set<string>(),
    dogs: [...(own?.dogs ?? []), ...(list?.dogs ?? [])],
  };
}

export function FeedRowView({ row, feed, uid, open, setOpen, reload, postButton }: {
  row: FeedRow;
  feed: ReturnType<typeof useFeed>;
  uid: string;
  open: FeedOpen;
  setOpen: (open: FeedOpen) => void;
  reload: () => void;
  /** Shown with the line saying nothing here is yours. */
  postButton: ReactNode;
}) {
  if (row.kind === 'section') {
    return (
      <>
        {/* Your posts still loading: say so above neighbors' heading. */}
        {row.section === 'neighbors' && open.yours && feed.loadingOwn && <ActivityIndicator color={colors.ink} style={styles.block} />}
        <Pressable
          style={({ pressed }) => [styles.heading, pressed && styles.pressed]}
          onPress={() => setOpen({ ...open, [row.section]: !row.open })}
          accessibilityRole="button" accessibilityLabel={row.title} accessibilityState={{ expanded: row.open }}
        >
          <Heading size={row.section === 'past' ? 20 : 24} style={styles.grow}>{row.title}</Heading>
          <Glyph name={row.open ? 'chevron-up' : 'chevron-down'} size={24} />
        </Pressable>
        {row.section === 'neighbors' && row.open && feed.loadingTheirs && <ActivityIndicator color={colors.ink} style={styles.block} />}
      </>
    );
  }
  if (row.kind === 'sub') return <Heading size={19} style={styles.block}>{row.title}</Heading>;
  if (row.kind === 'post') {
    return (
      <PostCard
        post={row.post} uid={uid} blocked={feed.blocked}
        dog={feed.dogs.find((d) => d.uid === row.post.authorUid)}
        // A changed post arrives through onPostChanged.
        onChanged={(updated) => { if (!updated) reload(); }}
      />
    );
  }
  if (row.kind === 'seeAll') {
    return <PaperButton small label="See all" onPress={() => setOpen({ ...open, all: true })} style={styles.block} />;
  }
  return (
    <Paper style={styles.empty}>
      <Text style={type.soft}>{row.kind === 'noneMine' ? 'Nothing of yours here right now.' : 'Nothing from neighbors right now.'}</Text>
      {row.kind === 'noneMine' ? postButton : <PaperButton small label="Check again" icon="refresh" onPress={reload} />}
    </Paper>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginBottom: 10 },
  grow: { flex: 1, minWidth: 0 },
  block: { marginBottom: 14 },
  empty: { gap: 10, marginBottom: 14 },
  pressed: { opacity: 0.85 },
});
