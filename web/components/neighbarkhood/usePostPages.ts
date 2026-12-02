'use client';
// web/components/neighbarkhood/usePostPages.ts
// One city post list, a page at a time: used by a category screen and the
// Neighbarkhood home screen.

import { useEffect, useRef, useState } from 'react';
import { loadPostsPage, onPostChanged, onTabVisible, trackPostChanges } from '../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import { applyPostChanges, type CityPost, type PostTemplate } from '../../../shared/cityFeed';
import { listOnFailure, listOnReturn } from '../../../shared/listReturn';

export interface PostList { posts: CityPost[]; cursor: unknown | null; blocked: Set<string>; dogs: Attendee[]; paged?: boolean }

interface Options {
  template: PostTemplate | 'all';
  uid: string | undefined;
  /** Which city to read, asked on every load. undefined: nothing to list. */
  loadCity: () => Promise<string | undefined>;
  /** True while the list is off screen, so its end is watched again once it returns. */
  paused?: boolean;
  /** Read again when the member returns to this tab. */
  reloadOnReturn?: boolean;
  /** Neighbors' posts only: the member's own are listed apart. */
  excludeOwn?: boolean;
}

export function usePostPages({ template, uid, loadCity, paused, reloadOnReturn, excludeOwn }: Options) {
  const [list, setList] = useState<PostList | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const latest = useRef(0); // a reload makes older reads stale
  const busy = useRef(false); // no next page while any read is running
  const city = useRef<string>();
  const end = useRef<HTMLDivElement>(null);
  const shown = useRef<PostList | null>(null); // the list on screen, for a read that finishes later
  const returning = useRef(false); // this reload is the member coming back to the tab
  const reload = () => setVersion((v) => v + 1);
  const wanted = template === 'all' ? undefined : template;

  // Another category or member: nothing on screen carries over.
  useEffect(() => setList(null), [uid, template]);

  useEffect(() => (reloadOnReturn ? onTabVisible(() => {
    returning.current = true;
    setVersion((v) => v + 1);
  }) : undefined), [reloadOnReturn]);

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen.
  useEffect(() => {
    const onBlocks = () => {
      setList(null);
      setVersion((v) => v + 1);
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  // A card that changed its own post: show that without re-reading the list.
  useEffect(() => onPostChanged((id, post) => {
    setList((l) => l && { ...l, posts: applyPostChanges(l.posts, new Map([[id, post]])) });
  }), []);

  // Declared before the load, so the load reads the current list.
  useEffect(() => { shown.current = list; }, [list]);

  useEffect(() => {
    const back = returning.current;
    returning.current = false;
    if (!uid) return undefined;
    const run = ++latest.current;
    busy.current = true;
    setFailed(false);
    setMoreFailed(false);
    setLoadingMore(false);
    const saved = trackPostChanges();
    (async () => {
      let blocksApplied = false;
      try {
        const where = await loadCity();
        if (run !== latest.current) return;
        const sameCity = where === city.current;
        city.current = where;
        if (!where) return;
        const blocked = await getBlockedUserIds(uid);
        if (run !== latest.current) return;
        if (back && sameCity) {
          // Coming back keeps further pages, and with them the reader's place and drafts.
          const { reload: again } = listOnReturn(shown.current, blocked);
          setList((l) => listOnReturn(l, blocked).list);
          blocksApplied = true;
          // Pages loaded only to fill a short list (nothing opened: paused) don't freeze it.
          if (!again && !paused) return;
        }
        const page = await loadPostsPage({ city: where, template: wanted, blocked: leftOut(blocked) });
        const dogs = await loadDogCards(Array.from(new Set(page.posts.map((p) => p.authorUid))));
        if (run === latest.current) setList({ ...page, posts: saved.apply(page.posts), blocked, dogs });
      } catch (error) {
        console.warn('Failed to load posts:', error);
        if (run !== latest.current) return;
        // The old list may hold someone blocked since it was read, unless this read applied the blocks.
        setList((l) => listOnFailure(l, blocksApplied));
        setFailed(true);
      } finally {
        saved.stop();
        if (run === latest.current) busy.current = false;
      }
    })();
    return () => { latest.current += 1; };
    // loadCity is a new function on every render; what it reads follows these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, template, version]);

  /** The authors a page skips over. */
  function leftOut(blocked: Set<string>) {
    return excludeOwn && uid ? new Set([...Array.from(blocked), uid]) : blocked;
  }

  async function loadMore() {
    const where = city.current;
    if (!where || !list?.cursor || busy.current) return;
    const run = latest.current;
    busy.current = true;
    setLoadingMore(true);
    setMoreFailed(false);
    const saved = trackPostChanges();
    try {
      const page = await loadPostsPage({ city: where, template: wanted, blocked: leftOut(list.blocked), cursor: list.cursor });
      const known = new Set(list.dogs.map((d) => d.uid));
      const dogs = await loadDogCards(Array.from(new Set(page.posts.map((p) => p.authorUid))).filter((id) => !known.has(id)));
      if (run === latest.current) {
        const posts = saved.apply(page.posts);
        setList((l) => l && { ...l, posts: [...l.posts, ...posts], cursor: page.cursor, dogs: [...l.dogs, ...dogs], paged: true });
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

  useEffect(() => {
    if (!end.current || moreFailed) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) void loadMore(); },
      { rootMargin: '200px' },
    );
    observer.observe(end.current);
    return () => observer.disconnect();
    // loadMore reads `list`, so a new list needs a new observer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, moreFailed, paused]);

  return { list, failed, version, reload, loadingMore, moreFailed, loadMore, end };
}
