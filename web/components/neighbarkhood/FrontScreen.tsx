'use client';
// web/components/neighbarkhood/FrontScreen.tsx
// The Neighbarkhood front screen: lost dogs, a tile per kind of post with its new
// count, then every post. Mine and Updates sit in the header, and the pinned
// "Bark" button belongs to the page (app/app/pack/page.tsx).
// Mirrors mobile/components/neighbarkhood/FrontScreen.tsx.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from '../icons';
import LostAlertCard from '../LostAlertCard';
import PostCard from './PostCard';
import MorePosts from './MorePosts';
import { usePostPages } from './usePostPages';
import CategoryGrid, { CategorySheet, CollapsedBar, type Tile } from './CategoryGrid';
import { TEMPLATE_ICONS, TEMPLATE_ORDER } from './templates';
import { loadCategoryCounts, loadLostAlerts, readSeen, type CityLostAlert } from '../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import { isTileEmpty, POST_TEMPLATES, sortForList, tileDetail } from '../../../shared/cityFeed';
import type { CategoryCounts } from '../../../shared/cityFeed';
import { placeCityKey } from '../../../shared/places';

interface Props { uid: string; city: string | undefined; state?: string; unread: boolean }

export default function FrontScreen({ city, ...rest }: Props) {
  if (!city) {
    return (
      <div className="card space-y-3 p-4">
        <p className="text-[15px] font-extrabold text-brown-mid">Add your city to your dog’s profile to see what’s happening nearby.</p>
        <Link href="/app/profile" className="btn-secondary inline-flex min-h-[44px] items-center">Go to my dog’s profile</Link>
      </div>
    );
  }
  return <Home key={city} city={city} {...rest} />;
}

function Home({ uid, city, state, unread }: Props & { city: string }) {
  // For the Sniff Spots tile's number of places.
  const cityKey = state?.trim() ? placeCityKey(city, state.trim()) : undefined;
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [countsFailed, setCountsFailed] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLElement>(null);
  const { list, failed, version, reload, loadingMore, moreFailed, loadMore, end } = usePostPages({
    template: 'all',
    uid,
    loadCity: async () => city,
    // Answers and replies arrive while the tab is in the background.
    reloadOnReturn: true,
  });

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen. The post list clears itself.
  useEffect(() => {
    const onBlocks = () => {
      setLost([]);
      setCounts(null);
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  // The post list's version moves on a retry, a return to the tab and a block.
  useEffect(() => {
    let active = true;
    setCountsFailed(false);
    (async () => {
      try {
        const blocked = await getBlockedUserIds(uid);
        // On its own, so a failed count never hides a lost dog.
        void loadLostAlerts(city, blocked).then((alerts) => { if (active) setLost(alerts); });
        const next = await loadCategoryCounts(city, uid, await readSeen(), blocked, cityKey);
        if (active) setCounts(next);
      } catch (error) {
        console.warn('Failed to load Neighbarkhood:', error);
        if (active) setCountsFailed(true);
      }
    })();
    return () => { active = false; };
  }, [uid, city, cityKey, version]);

  useEffect(() => {
    if (!grid.current) return undefined;
    // Only once it has left through the top, not while it is still below the fold.
    const observer = new IntersectionObserver(([entry]) => {
      setCollapsed(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(grid.current);
    return () => observer.disconnect();
  }, []);

  // The sheet belongs to the bar, so it goes when the grid is back.
  useEffect(() => { if (!collapsed) setSheetOpen(false); }, [collapsed]);

  function showList() {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    feed.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
    feed.current?.focus({ preventScroll: true });
  }

  const newTotal = counts ? TEMPLATE_ORDER.reduce((n, k) => n + counts.byTemplate[k].newCount, 0) : 0;
  const tiles: Tile[] = [
    {
      type: 'all', label: 'All', icon: 'view-grid', count: counts?.all, newCount: newTotal, empty: counts?.all === 0,
      detail: !counts ? '' : counts.all === 0 ? 'Nothing yet' : newTotal > 0 ? `${newTotal} new` : 'Nothing new',
    },
    ...TEMPLATE_ORDER.map((k) => {
      const c = counts?.byTemplate[k];
      return {
        type: k, label: POST_TEMPLATES[k].label, icon: TEMPLATE_ICONS[k], count: c?.count, newCount: c?.newCount ?? 0,
        empty: !!c && isTileEmpty(k, c.count, c.places),
        detail: c ? tileDetail(k, c.count, c.newCount, c.newest, Date.now(), c.places) : '',
      };
    }),
  ];

  const now = Date.now();
  const posts = list ? sortForList('all', list.posts.filter((p) => !list.blocked.has(p.authorUid)), now) : [];

  return (
    <div>
      {collapsed && <CollapsedBar newTotal={newTotal} unread={unread} onOpen={() => setSheetOpen(true)} />}
      {sheetOpen && (
        <CategorySheet
          tiles={tiles}
          onClose={() => setSheetOpen(false)}
          // After the sheet has closed and handed focus back.
          onAll={() => { setSheetOpen(false); setTimeout(showList); }}
        />
      )}
      <div className="space-y-3.5">
        {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} compact />)}
        <div ref={grid}>
          <CategoryGrid tiles={tiles} onAll={showList} />
        </div>
        {/* scroll-mt clears the collapsed bar. */}
        <section ref={feed} tabIndex={-1} aria-label="All posts" className="scroll-mt-20 space-y-3">
          {(failed || countsFailed) && (
            <div className="card space-y-2 p-4">
              <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load your neighbors’ posts.</p>
              <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
            </div>
          )}
          {!list && !failed && (
            <div className="flex items-center justify-center py-16">
              <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={32} /></span>
            </div>
          )}
          {/* shortcut: sorted across loaded pages only; fine while a city holds a few dozen live posts */}
          {list && posts.map((post) => (
            <PostCard
              key={post.id} post={post} uid={uid} blocked={list.blocked}
              dog={list.dogs.find((d) => d.uid === post.authorUid)}
              // A changed post arrives through onPostChanged.
              onChanged={(updated) => { if (!updated) reload(); }}
            />
          ))}
          {list && posts.length === 0 && (
            <div className="card space-y-2 p-4">
              <p className="text-[15px] font-extrabold text-brown-mid">Nothing here right now.</p>
              <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Check again</button>
            </div>
          )}
          {!!list?.cursor && <MorePosts end={end} loading={loadingMore} failed={moreFailed} onMore={() => void loadMore()} />}
        </section>
      </div>
    </div>
  );
}
