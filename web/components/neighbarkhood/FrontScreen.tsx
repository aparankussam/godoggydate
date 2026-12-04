'use client';
// web/components/neighbarkhood/FrontScreen.tsx
// The Neighbarkhood front screen: lost dogs, the tile grid with its new counts,
// and the feed under the selected tile. The lost-dog bar and the pinned "Bark"
// button belong to the page (app/app/pack/page.tsx).
// Mirrors mobile/components/neighbarkhood/FrontScreen.tsx.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import LostAlertCard from '../LostAlertCard';
import FilterFeed from './FilterFeed';
import MyBarks from './MyBarks';
import CategoryGrid, { CategorySheet, CollapsedBar } from './CategoryGrid';
import { loadCategoryCounts, loadLostAlerts, markCategorySeen, onTabVisible, readSeen, type CityLostAlert } from '../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import { filterTitle, gridNewTotal } from '../../../shared/cityFeed';
import type { CategoryCounts, FeedFilter, PostTemplate } from '../../../shared/cityFeed';

interface Props {
  uid: string; city: string | undefined;
  filter: FeedFilter;
  onFilter: (filter: FeedFilter) => void;
  /** The number on My Barks. */
  barks: number;
  /** Opens the post form on a type; without it (an unfinished profile) none is offered. */
  onPost?: (template: PostTemplate) => void;
  /** The round lost-dog button for the collapsed bar; none for a memorial profile. */
  siren?: ReactNode;
}

export default function FrontScreen({ city, ...rest }: Props) {
  if (!city) {
    // Your own posts and chats don't need a city.
    if (rest.filter === 'mine') return <div className="space-y-3"><MyBarks key={rest.uid} uid={rest.uid} reloadToken={0} /></div>;
    return (
      <div className="card space-y-3 p-4">
        <p className="text-[15px] font-extrabold text-brown-mid">Add your city to your dog’s profile to see what’s happening nearby.</p>
        <Link href="/app/profile" className="btn-secondary inline-flex min-h-[44px] items-center">Go to my dog’s profile</Link>
      </div>
    );
  }
  return <Home key={city} city={city} {...rest} />;
}

/** The counts with one type's tile read: no badge. */
function withRead(counts: CategoryCounts, type: FeedFilter): CategoryCounts {
  if (type === 'all' || type === 'mine') return counts;
  return { ...counts, byTemplate: { ...counts.byTemplate, [type]: { ...counts.byTemplate[type], newCount: 0 } } };
}

function Home({ uid, city, filter, onFilter, barks, onPost, siren }: Props & { city: string }) {
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [countsFailed, setCountsFailed] = useState(false);
  // The filter on screen when a slower counts read lands.
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);
  const [collapsed, setCollapsed] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLElement>(null);

  /** Opening a type's tile reads it: its badge goes. */
  function clearBadge(type: FeedFilter) {
    if (type === 'all' || type === 'mine') return;
    markCategorySeen(type);
    setCounts((c) => c && withRead(c, type));
  }
  // A link can land on a filter without a tap. Declared before the counts are read.
  useEffect(() => clearBadge(filter), [filter]);

  useEffect(() => onTabVisible(reload), []);

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen. The feed clears itself.
  useEffect(() => {
    const onBlocks = () => {
      setLost([]);
      setCounts(null);
      reload();
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  useEffect(() => {
    let active = true;
    setCountsFailed(false);
    (async () => {
      try {
        const blocked = await getBlockedUserIds(uid);
        // On its own, so a failed count never hides a lost dog.
        void loadLostAlerts(city, blocked).then((alerts) => { if (active) setLost(alerts); });
        const next = await loadCategoryCounts(city, uid, await readSeen(), blocked);
        if (active) setCounts(withRead(next, filterRef.current));
      } catch (error) {
        console.warn('Failed to load Neighbarkhood:', error);
        if (active) setCountsFailed(true);
      }
    })();
    return () => { active = false; };
  }, [uid, city, version]);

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

  function press(type: FeedFilter) {
    clearBadge(type);
    onFilter(type);
  }

  return (
    <div>
      {collapsed && (
        <CollapsedBar
          newTotal={gridNewTotal(counts)} barks={barks} siren={siren} onOpen={() => setSheetOpen(true)}
          onBarks={() => { press('mine'); setTimeout(showList); }}
        />
      )}
      {sheetOpen && (
        <CategorySheet
          counts={counts} barksNew={barks} selected={filter}
          onClose={() => setSheetOpen(false)}
          // After the sheet has closed and handed focus back.
          onPress={(type) => { setSheetOpen(false); setTimeout(() => { press(type); showList(); }); }}
        />
      )}
      <div className="space-y-3.5">
        {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} compact={filter !== 'found_dog'} />)}
        <div ref={grid}>
          <CategoryGrid counts={counts} barksNew={barks} selected={filter} onPress={press} />
        </div>
        {/* scroll-mt clears the collapsed bar. */}
        <section ref={feed} tabIndex={-1} aria-label={filterTitle(filter)} className="scroll-mt-20 space-y-3">
          <h2 className="font-display text-[24px] leading-tight text-brown">{filterTitle(filter)}</h2>
          {countsFailed && (
            <div className="card space-y-2 p-4">
              <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load your neighbors’ posts.</p>
              <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
            </div>
          )}
          {filter === 'mine'
            ? <MyBarks key={uid} uid={uid} reloadToken={version} />
            : <FilterFeed key={filter} filter={filter} uid={uid} city={city} onPost={onPost} onReload={reload} />}
        </section>
      </div>
    </div>
  );
}
