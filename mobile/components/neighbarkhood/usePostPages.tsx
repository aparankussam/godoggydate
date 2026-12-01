// The paged list of one category's posts (or all of them), shared by the category
// screen and the Neighbarkhood home. The screen decides when to call load().

import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors } from '../../constants/theme';
import { PaperButton, Slip } from '../pack/kit';
import { useSession } from '../../lib/session';
import { loadPostsPage, onPostChanged, trackPostChanges } from '../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { getBlockedUserIds, onBlocksChanged } from '../../lib/blocks';
import { applyPostChanges } from '../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../shared/cityFeed';

interface List { posts: CityPost[]; cursor: unknown | null; blocked: Set<string>; dogs: PackDayAttendee[] }

/** With `excludeOwn`, neighbors' posts only: the member's own are listed apart. */
export function usePostPages(template: PostTemplate | 'all', excludeOwn = false) {
  const { user, profile } = useSession();
  const uid = user?.uid;
  const city = profile?.city?.trim();
  const only = template === 'all' ? undefined : template;
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0); // a reload makes older reads stale
  const busy = useRef(false); // no next page while any read is running
  const used = useRef<unknown>(null); // the cursor already appended, if the list has not rendered since
  const paged = useRef(false); // whether pages beyond the first are showing

  const load = useCallback(async () => {
    if (!uid || !city) return;
    const run = ++latest.current;
    busy.current = true;
    setFailed(false);
    setMoreFailed(false);
    setLoadingMore(false);
    const saved = trackPostChanges();
    try {
      const blocked = await getBlockedUserIds(uid);
      const leftOut = excludeOwn ? new Set([...blocked, uid]) : blocked;
      const page = await loadPostsPage({ city, template: only, blocked: leftOut });
      const dogs = await loadDogCards([...new Set(page.posts.map((p) => p.authorUid))]);
      if (run === latest.current) {
        paged.current = false;
        used.current = null;
        setList({ ...page, posts: saved.apply(page.posts), blocked, dogs });
      }
    } catch (error) {
      console.warn('Failed to load posts:', error);
      if (run === latest.current) setFailed(true);
    } finally {
      saved.stop();
      if (run === latest.current) {
        busy.current = false;
        setRefreshing(false);
      }
    }
  }, [uid, city, only, excludeOwn]);

  // A post changed here or on its own screen.
  useEffect(() => onPostChanged((id, post) => {
    setList((l) => l && { ...l, posts: applyPostChanges(l.posts, new Map([[id, post]])) });
  }), []);

  // A member blocked here (a lost alert, say) or on another screen is hidden too.
  const rereadBlocks = useCallback(() => {
    if (!uid) return;
    void getBlockedUserIds(uid).then((blocked) => {
      setList((l) => (l && [...blocked].some((id) => !l.blocked.has(id)) ? { ...l, blocked } : l));
    }).catch((error) => console.warn('Failed to load blocks:', error));
  }, [uid]);
  useFocusEffect(rereadBlocks);
  useEffect(() => onBlocksChanged(rereadBlocks), [rereadBlocks]);

  async function loadMore() {
    if (!city || !list?.cursor || list.cursor === used.current || busy.current) return;
    const run = latest.current;
    busy.current = true;
    setLoadingMore(true);
    setMoreFailed(false);
    const saved = trackPostChanges();
    try {
      const leftOut = excludeOwn && uid ? new Set([...list.blocked, uid]) : list.blocked;
      const page = await loadPostsPage({ city, template: only, blocked: leftOut, cursor: list.cursor });
      const known = new Set(list.dogs.map((d) => d.uid));
      const dogs = await loadDogCards([...new Set(page.posts.map((p) => p.authorUid))].filter((id) => !known.has(id)));
      if (run === latest.current) {
        const posts = saved.apply(page.posts);
        paged.current = true;
        used.current = list.cursor;
        setList((l) => l && { ...l, posts: [...l.posts, ...posts], cursor: page.cursor, dogs: [...l.dogs, ...dogs] });
      }
    } catch (error) {
      console.warn('Failed to load more posts:', error);
      if (run === latest.current) setMoreFailed(true);
    } finally {
      saved.stop();
      if (run === latest.current) {
        busy.current = false;
        setLoadingMore(false);
      }
    }
  }

  return { list, failed, moreFailed, loadingMore, refreshing, setRefreshing, load, loadMore, paged };
}

/** What stands under the list while there are more pages. */
export function MorePosts({ pages }: { pages: ReturnType<typeof usePostPages> }) {
  if (pages.loadingMore) return <ActivityIndicator color={colors.ink} style={styles.block} />;
  if (!pages.list?.cursor) return null;
  return (
    <>
      {pages.moreFailed && <Slip tone="error" style={styles.block}>We couldn’t load more posts.</Slip>}
      <PaperButton small label={pages.moreFailed ? 'Try again' : 'Show more'} onPress={() => void pages.loadMore()} />
    </>
  );
}

const styles = StyleSheet.create({ block: { marginBottom: 14 } });
