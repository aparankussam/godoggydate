'use client';
// web/components/neighbarkhood/PostGroups.tsx
// A Neighbarkhood list of neighbors' posts, "Neigh-barks": on home with live
// safety posts pinned on top and closed ones left out; in a category with a line
// to your own posts there. The rows come from shared/cityFeedGroups.ts.
// Mirrors mobile/components/neighbarkhood/PostGroups.tsx.

import { useEffect, useState, type ReactNode } from 'react';
import PostCard from './PostCard';
import MorePosts from './MorePosts';
import OwnPostsLine from './OwnPostsLine';
import type { usePostPages } from './usePostPages';
import { Icon } from '../icons';
import { loadNeighborCount, loadPostsPage, onPostChanged, trackPostChanges } from '../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { applyPostChanges, PINNED_TEMPLATES, pinnedSafety, sortForList } from '../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../shared/cityFeed';
import { neighborRows, type FeedGrouping } from '../../../shared/cityFeedGroups';

interface Props {
  uid: string;
  city: string;
  /** undefined: every category. */
  template?: PostTemplate;
  grouping?: FeedGrouping;
  /** Neighbors' pages, from usePostPages with excludeOwn. */
  pages: ReturnType<typeof usePostPages>;
  /** "See all" was tapped. */
  all: boolean;
  onAll: () => void;
  home?: boolean;
  /** The ways to post, under "Be the first to bark". */
  quiet: ReactNode;
}

interface Safety { posts: CityPost[]; dogs: Attendee[]; failed: boolean }

const NONE: readonly PostTemplate[] = [];

export default function PostGroups({ uid, city, template, grouping, pages, all, onAll, home, quiet }: Props) {
  const { list, failed, version, reload, loadingMore, moreFailed, loadMore, end } = pages;
  const [safety, setSafety] = useState<Safety | null>(null); // home's pinned types; null until read
  const [count, setCount] = useState<number>();

  useEffect(() => onPostChanged((id, post) => {
    setSafety((s) => s && { ...s, posts: applyPostChanges(s.posts, new Map([[id, post]])) });
  }), []);

  useEffect(() => {
    const onBlocks = () => setSafety(null);
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  // Another member or category: nothing on screen carries over.
  useEffect(() => { setSafety(null); setCount(undefined); }, [uid, city, template]);

  useEffect(() => {
    let active = true; // a reload makes this read stale
    const blockedIds = getBlockedUserIds(uid);
    if (home) {
      // Read by type, so an older warning isn't lost behind the first page.
      const saved = trackPostChanges();
      (async () => {
        try {
          const skipped = new Set([...Array.from(await blockedIds), uid]);
          const found = await Promise.all(PINNED_TEMPLATES.map((t) => loadPostsPage({ city, template: t, blocked: skipped })));
          const posts = found.flatMap((page) => page.posts);
          const dogs = await loadDogCards(Array.from(new Set(posts.map((p) => p.authorUid))));
          if (active) setSafety({ posts: saved.apply(posts), dogs, failed: false });
        } catch (error) {
          console.warn('Failed to load safety posts:', error);
          if (active) setSafety((s) => s ?? { posts: [], dogs: [], failed: true });
        } finally {
          saved.stop();
        }
      })();
    }
    // On its own: without it "See all" has no number.
    blockedIds
      .then((blocked) => loadNeighborCount(city, uid, blocked, template, home ? PINNED_TEMPLATES : NONE))
      .then((n) => { if (active) setCount(n); })
      .catch((error) => console.warn('Failed to count posts:', error));
    return () => { active = false; };
  }, [uid, city, template, home, version]);

  const now = Date.now();
  const blocked = list?.blocked ?? new Set<string>();
  const ready = !home || safety !== null;
  // Blocked authors are left out here too, so no heading stands over nothing.
  const theirs = list && ready
    ? sortForList(template ?? 'all', list.posts.filter((p) => !blocked.has(p.authorUid) && p.authorUid !== uid), now)
    : null;
  const { rows, short } = neighborRows({
    theirs,
    pinned: safety ? pinnedSafety(safety.posts, uid, blocked, now) : [],
    count: safety?.failed ? undefined : count,
    hasMore: !!list?.cursor,
    all,
    hideClosed: !!home,
    // If the pinned read failed, safety posts stay in the list instead.
    skip: home && !safety?.failed ? PINNED_TEMPLATES : NONE,
    grouping,
    nowMs: now,
  });

  // A page of closed or safety posts leaves the list short: read on.
  useEffect(() => {
    if (short && !moreFailed) void loadMore();
    // loadMore is a new function on every render and reads `list`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [short, list, moreFailed]);

  const dogs = [...(safety?.dogs ?? []), ...(list?.dogs ?? [])];

  return (
    <>
      {!home && <OwnPostsLine uid={uid} template={template} version={version} />}
      <h2 className="font-display text-[24px] leading-tight text-brown">Neigh-barks</h2>
      {failed && (
        <div className="card space-y-2 p-4">
          <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load these posts. Check your connection and try again.</p>
          <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
        </div>
      )}
      {((!theirs && !failed) || (rows.length === 0 && short && !moreFailed)) && (
        <div className="flex items-center justify-center py-8">
          <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={32} /></span>
        </div>
      )}
      {rows.map((row) => {
        if (row.kind === 'sub') return <h3 key={row.key} className="font-display text-[19px] leading-none text-brown">{row.title}</h3>;
        if (row.kind === 'post') {
          return (
            <PostCard
              key={row.key} post={row.post} uid={uid} blocked={blocked} compact={home}
              dog={dogs.find((d) => d.uid === row.post.authorUid)}
              // A changed post arrives through onPostChanged.
              onChanged={(updated) => { if (!updated) reload(); }}
            />
          );
        }
        if (row.kind === 'seeAll') {
          return (
            <button key={row.key} type="button" className="chip min-h-[44px] px-4" onClick={onAll}>
              {row.count ? `See all ${row.count}` : 'See all'}
            </button>
          );
        }
        return (
          <div key={row.key} className="card space-y-2 p-4">
            <p className="font-display text-[20px] leading-tight text-brown">Be the first to bark</p>
            {quiet}
          </div>
        );
      })}
      {(all || short) && !!list?.cursor && <MorePosts end={end} loading={loadingMore} failed={moreFailed} onMore={() => void loadMore()} />}
    </>
  );
}
