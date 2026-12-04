// The open posts under the grid for one tile: yours and your neighbors', newest
// posted first (walks soonest first). Key it by filter, so one filter's read can
// never show under another heading. Rules: shared/cityFeed.ts.

import { useCallback, useEffect, useState, type MutableRefObject } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors } from '../../constants/theme';
import { Glyph, Heading, Paper, PaperButton, Slip, type } from '../pack/kit';
import PostCard from './PostCard';
import FeedTabs from './FeedTabs';
import { TEMPLATE_GLYPHS } from './templates';
import { MorePosts, usePostPages } from './usePostPages';
import { loadPostsPage, onPostChanged, trackPostChanges } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { allFeed, applyPostChanges, feedTabs, openingTab, PINNED_TEMPLATES, POST_TEMPLATES } from '../../../shared/cityFeed';
import type { CityPost, FeedFilter, PostTemplate } from '../../../shared/cityFeed';

/** What a quiet street is invited to post. */
const FIRST_BARKS: PostTemplate[] = ['walk_buddy', 'ask', 'free_lend'];
/** Fewer than this on screen and the next page is read without waiting for a scroll. */
const FILLS_SCREEN = 4;

interface Safety { posts: CityPost[]; dogs: PackDayAttendee[] }

/** The safety posts All can pin, read by type so an older warning is not lost behind the first page. */
async function loadSafety(city: string, uid: string): Promise<Safety> {
  const blocked = await getBlockedUserIds(uid);
  const pages = await Promise.all(PINNED_TEMPLATES.map((template) => loadPostsPage({ city, template, blocked })));
  const posts = pages.flatMap((p) => p.posts);
  return { posts, dogs: await loadDogCards([...new Set(posts.map((p) => p.authorUid))]) };
}

interface Props {
  filter: Exclude<FeedFilter, 'mine'>;
  uid: string;
  city: string;
  reloadToken: number;
  /** Filled with what the tab calls when its scroll nears the end. */
  loadMoreRef: MutableRefObject<(() => void) | null>;
  /** Opens the post form on a type; without it (an unfinished profile) none is offered. */
  onPost?: (template: PostTemplate) => void;
}

export default function FilterFeed({ filter, uid, city, reloadToken, loadMoreRef, onPost }: Props) {
  const tabbed = filter === 'walk_buddy' || filter === 'sitter_swap' ? filter : null;
  const pages = usePostPages(filter, !!tabbed);
  const { list, failed, moreFailed, load, loadMore, paged } = pages;
  const [safety, setSafety] = useState<Safety | null>(null);
  const [safetyFailed, setSafetyFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [tab, setTab] = useState<string | null>(null); // null until the first read picks one
  // What the list was last asked for; a change reloads it even with more pages showing.
  const [asked] = useState<{ key: string }>(() => ({ key: '' }));

  useEffect(() => onPostChanged((id, post) => {
    setSafety((s) => s && { ...s, posts: applyPostChanges(s.posts, new Map([[id, post]])) });
  }), []);

  useFocusEffect(
    useCallback(() => {
      // Coming back from a post keeps the extra pages you had scrolled to.
      const key = `${reloadToken}.${retry}`;
      if (asked.key !== key || !paged.current) {
        asked.key = key;
        void load();
      }
      if (filter !== 'all') return undefined;
      let active = true;
      setSafetyFailed(false);
      const saved = trackPostChanges();
      loadSafety(city, uid)
        .then((next) => { if (active) setSafety({ ...next, posts: saved.apply(next.posts) }); })
        .catch((error) => {
          console.warn('Failed to load pinned posts:', error);
          if (active) setSafetyFailed(true);
        })
        .finally(saved.stop);
      return () => { active = false; };
    }, [filter, city, uid, reloadToken, retry, load, asked, paged]),
  );

  // All waits for its pinned posts (or their failure), so it never calls a street with a warning quiet.
  const ready = !!list && (filter !== 'all' || !!safety || safetyFailed);
  const now = Date.now();
  const { pinned, rest } = ready
    ? allFeed(list.posts, filter === 'all' ? safety?.posts ?? [] : [], list.blocked, now)
    : { pinned: [], rest: [] };
  const tabs = tabbed && ready ? feedTabs(tabbed, list.posts.filter((p) => !list.blocked.has(p.authorUid)), now) : null;
  if (tabs && tab === null) setTab(openingTab(tabs));
  const current = tabs && (tabs.find((t) => t.id === tab) ?? tabs[0]);
  const posts = current ? current.posts : rest;
  const short = ready && !tabbed && !!list.cursor && pinned.length + posts.length < FILLS_SCREEN;

  // shortcut: every loaded post is mounted in the tab's one scroller; virtualize if a city outgrows a few pages
  useEffect(() => {
    loadMoreRef.current = () => { if (!moreFailed) void loadMore(); };
    return () => { loadMoreRef.current = null; };
  });

  // Too few to scroll: the next page. loadMore ignores a call while one is running.
  useEffect(() => { if (short && !moreFailed) void loadMore(); });

  const dogs = [...(safety?.dogs ?? []), ...(list?.dogs ?? [])];
  const card = (post: CityPost) => (
    <PostCard
      key={post.id} post={post} uid={uid} blocked={list!.blocked} compact={filter === 'all'}
      dog={dogs.find((d) => d.uid === post.authorUid)}
      // A changed post arrives through onPostChanged.
      onChanged={(updated) => { if (!updated) setRetry((n) => n + 1); }}
    />
  );
  const anyFailure = failed || safetyFailed;
  const quiet = ready && !anyFailure && !list.cursor && pinned.length + posts.length === 0;

  return (
    <View>
      {anyFailure && (
        <Slip tone="error" style={styles.block}>
          <Text style={type.body}>We couldn’t load these posts. Check your connection and try again.</Text>
          <PaperButton small label="Try again" icon="refresh" onPress={() => setRetry((n) => n + 1)} style={styles.retry} />
        </Slip>
      )}
      {!ready && !failed && <ActivityIndicator color={colors.ink} style={styles.block} />}
      {tabs && current && (
        <FeedTabs tabs={tabs.map((t) => ({ id: t.id, label: t.label, count: t.posts.length }))} selected={current.id} onSelect={setTab} />
      )}
      {pinned.map((post) => (
        <View key={post.id} style={styles.pinned}>
          <View style={styles.pinnedRow}>
            <Glyph name="pin" size={16} />
            <Text style={type.strong}>Pinned</Text>
          </View>
          {card(post)}
        </View>
      ))}
      {posts.map(card)}
      {quiet && (
        <Paper style={styles.quiet}>
          <Heading size={22}>{filter === 'all' ? 'Be the first to bark' : POST_TEMPLATES[filter].label}</Heading>
          {filter !== 'all' && <Text style={type.soft}>Nothing here yet. Be the first to bark.</Text>}
          {!onPost
            ? <Text style={type.soft}>Finish your dog’s profile to post to your neighbors.</Text>
            : filter === 'all'
              ? FIRST_BARKS.map((t) => <PaperButton key={t} small label={POST_TEMPLATES[t].label} icon={TEMPLATE_GLYPHS[t]} onPress={() => onPost(t)} />)
              : <PaperButton small label="Bark to your neighbors" icon={TEMPLATE_GLYPHS[filter]} onPress={() => onPost(filter)} />}
        </Paper>
      )}
      <MorePosts pages={pages} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 14 },
  retry: { alignSelf: 'flex-start', marginTop: 10 },
  quiet: { gap: 10, marginBottom: 14 },
  pinned: { borderWidth: 3, borderColor: colors.amberSpine, borderRadius: 18, backgroundColor: colors.goldLight, paddingHorizontal: 6, paddingTop: 6, marginBottom: 14 },
  pinnedRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, paddingBottom: 6 },
});
