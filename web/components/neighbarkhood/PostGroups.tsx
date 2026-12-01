'use client';
// web/components/neighbarkhood/PostGroups.tsx
// A Neighbarkhood list as two groups: yours (with Past under it), then
// neighbors'. The rows come from shared/cityFeedGroups.ts. Mirrors
// mobile/components/neighbarkhood/PostGroups.tsx.

import { useEffect, useState, type ReactNode } from 'react';
import PostCard from './PostCard';
import type { PostList } from './usePostPages';
import { Icon } from '../icons';
import { loadNeighborCount, loadOwnPosts, onPostChanged, trackPostChanges } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { applyPostChanges, sortForList, splitOwnPosts } from '../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../shared/cityFeed';
import { buildFeedRows, feedNoun, type FeedGrouping, type FeedOpen } from '../../../shared/cityFeedGroups';

interface Props {
  uid: string;
  city: string;
  /** undefined: every category. */
  template?: PostTemplate;
  grouping?: FeedGrouping;
  /** Neighbors' pages, from usePostPages with excludeOwn. */
  list: PostList | null;
  failed: boolean;
  /** Moves on a retry, a return to the tab and a block. */
  version: number;
  reload: () => void;
  open: FeedOpen;
  setOpen: (open: FeedOpen) => void;
  /** Shown with the line saying nothing here is yours. */
  postButton: ReactNode;
  /** The "Show more" end of neighbors' pages. */
  more: ReactNode;
}

const LINE = 'text-[15px] font-extrabold text-brown-mid';

export default function PostGroups({ uid, city, template, grouping, list, failed, version, reload, open, setOpen, postButton, more }: Props) {
  const [own, setOwn] = useState<{ posts: CityPost[]; dogs: Attendee[] } | null>(null);
  const [ownFailed, setOwnFailed] = useState(false);
  const [count, setCount] = useState<number>();

  useEffect(() => onPostChanged((id, post) => {
    setOwn((o) => o && { ...o, posts: applyPostChanges(o.posts, new Map([[id, post]])) });
  }), []);

  // Another member or category: nothing on screen carries over.
  useEffect(() => { setOwn(null); setCount(undefined); }, [uid, city, template]);

  useEffect(() => {
    let active = true; // a reload makes this read stale
    setOwnFailed(false);
    const saved = trackPostChanges();
    (async () => {
      try {
        const [posts, dogs] = await Promise.all([loadOwnPosts(uid), loadDogCards([uid])]);
        if (active) setOwn({ posts: saved.apply(posts), dogs });
      } catch (error) {
        console.warn('Failed to load your posts:', error);
        if (active) setOwnFailed(true);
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
  }, [uid, city, template, version]);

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
  const blocked = list?.blocked ?? new Set<string>();
  const dogs = [...(own?.dogs ?? []), ...(list?.dogs ?? [])];
  const spinner = (
    <div className="flex items-center justify-center py-8">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={32} /></span>
    </div>
  );

  return (
    <>
      {(failed || ownFailed) && (
        <div className="card space-y-2 p-4">
          <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load these posts. Check your connection and try again.</p>
          <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
        </div>
      )}
      {rows.map((row) => {
        if (row.kind === 'section') {
          const past = row.section === 'past';
          return (
            <div key={row.key} className="space-y-3">
              {/* Your posts still loading: say so above neighbors' heading. */}
              {row.section === 'neighbors' && open.yours && !own && !ownFailed && spinner}
              <h2>
                <button
                  type="button"
                  aria-expanded={row.open}
                  onClick={() => setOpen({ ...open, [row.section]: !row.open })}
                  className={`flex min-h-[44px] w-full items-center justify-between gap-2 text-left font-display leading-tight text-brown ${past ? 'text-[20px]' : 'text-[24px]'}`}
                >
                  <span>{row.title}</span>
                  <span aria-hidden="true" className={`inline-flex ${row.open ? '-rotate-90' : 'rotate-180'}`}><Icon name="chevron-left" size={22} /></span>
                </button>
              </h2>
              {row.section === 'neighbors' && row.open && !theirs && !failed && spinner}
            </div>
          );
        }
        if (row.kind === 'sub') return <h3 key={row.key} className="font-display text-[19px] leading-none text-brown">{row.title}</h3>;
        if (row.kind === 'post') {
          return (
            <PostCard
              key={row.key} post={row.post} uid={uid} blocked={blocked}
              dog={dogs.find((d) => d.uid === row.post.authorUid)}
              // A changed post arrives through onPostChanged.
              onChanged={(updated) => { if (!updated) reload(); }}
            />
          );
        }
        if (row.kind === 'seeAll') {
          return <button key={row.key} type="button" className="chip min-h-[44px] px-4" onClick={() => setOpen({ ...open, all: true })}>See all</button>;
        }
        return (
          <div key={row.key} className="card space-y-2 p-4">
            <p className={LINE}>{row.kind === 'noneMine' ? 'Nothing of yours here right now.' : 'Nothing from neighbors right now.'}</p>
            {row.kind === 'noneMine' ? postButton : <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Check again</button>}
          </div>
        );
      })}
      {more}
    </>
  );
}
