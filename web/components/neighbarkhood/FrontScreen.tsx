'use client';
// web/components/neighbarkhood/FrontScreen.tsx
// The Neighbarkhood front screen: lost dogs, one tile per kind of post with its
// live count, and the two newest posts from other members. The pinned "Bark"
// button belongs to the page (app/app/pack/page.tsx).
// Mirrors mobile/components/neighbarkhood/FrontScreen.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon, type IconName } from '../icons';
import LostAlertCard from '../LostAlertCard';
import { TEMPLATE_ICONS, TEMPLATE_ORDER } from './templates';
import { loadCategoryCounts, loadLostAlerts, loadPostsPage, readSeen, type CityLostAlert } from '../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { POST_TEMPLATES, tileDetail } from '../../../shared/cityFeed';
import type { CategoryCounts, CityPost } from '../../../shared/cityFeed';

/** The two newest live posts by other members, paging past your own. */
async function loadLatest(city: string, uid: string, blocked: ReadonlySet<string>): Promise<CityPost[]> {
  const found: CityPost[] = [];
  let cursor: unknown | null = null;
  do {
    const page: Awaited<ReturnType<typeof loadPostsPage>> = await loadPostsPage({ city, blocked, cursor });
    found.push(...page.posts.filter((p) => p.authorUid !== uid && POST_TEMPLATES[p.template]));
    cursor = page.cursor;
  } while (found.length < 2 && cursor);
  return found.slice(0, 2);
}

export default function FrontScreen({ uid, city }: { uid: string; city: string | undefined }) {
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [latest, setLatest] = useState<{ posts: CityPost[]; dogs: Attendee[] }>({ posts: [], dogs: [] });
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen.
  useEffect(() => {
    const reload = () => {
      setLatest({ posts: [], dogs: [] });
      setLost([]);
      setCounts(null);
      setVersion((v) => v + 1);
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, reload);
  }, []);

  useEffect(() => {
    if (!city) return undefined;
    let active = true;
    setFailed(false);
    (async () => {
      try {
        const blocked = await getBlockedUserIds(uid);
        // On its own, so a failed count never hides a lost dog.
        void loadLostAlerts(city, blocked).then((alerts) => { if (active) setLost(alerts); });
        const [nextCounts, posts] = await Promise.all([
          readSeen().then((seen) => loadCategoryCounts(city, seen, blocked)),
          loadLatest(city, uid, blocked),
        ]);
        const dogs = await loadDogCards(posts.map((p) => p.authorUid));
        if (!active) return;
        setCounts(nextCounts);
        setLatest({ posts, dogs });
      } catch (error) {
        console.warn('Failed to load Neighbarkhood:', error);
        if (active) setFailed(true);
      }
    })();
    return () => { active = false; };
  }, [uid, city, version]);

  if (!city) {
    return <p className="card p-4 text-[15px] font-extrabold text-brown-mid">Add your city to your dog’s profile to see what’s happening nearby.</p>;
  }

  const newTotal = counts ? TEMPLATE_ORDER.reduce((n, k) => n + counts.byTemplate[k].newCount, 0) : 0;
  const tiles: Array<{ type: string; label: string; icon: IconName; count?: number; detail: string }> = [
    {
      type: 'all', label: 'All', icon: 'view-grid', count: counts?.all,
      detail: !counts ? '' : counts.all === 0 ? 'Nothing yet' : newTotal > 0 ? `${newTotal} new` : 'Nothing new',
    },
    ...TEMPLATE_ORDER.map((k) => {
      const c = counts?.byTemplate[k];
      return {
        type: k, label: POST_TEMPLATES[k].label, icon: TEMPLATE_ICONS[k], count: c?.count,
        detail: c ? tileDetail(k, c.count, c.newCount, c.newest) : '',
      };
    }),
  ];

  return (
    <div className="space-y-3">
      {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} compact />)}
      {failed && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load your neighbors’ posts.</p>
          <button type="button" className="chip min-h-[44px] px-4" onClick={() => setVersion((v) => v + 1)}>Try again</button>
        </div>
      )}
      <ul className="grid grid-cols-2 gap-2">
        {tiles.map((t) => (
          <li key={t.type} className="min-w-0">
            <Link
              href={`/app/pack/city/${t.type}`}
              aria-label={t.count === undefined ? t.label : `${t.label}, ${t.count} ${t.count === 1 ? 'post' : 'posts'}, ${t.detail}`}
              className={`flex h-full min-h-[58px] flex-col justify-center rounded-2xl border-2 border-brown bg-cream px-2.5 py-1.5 text-brown ${t.count === 0 ? 'border-dashed' : ''}`}
            >
              <span className="flex items-center gap-1.5">
                <Icon name={t.icon} />
                <span className="min-w-0 text-[14px] font-black leading-tight">{t.label}</span>
                {!!t.count && <span className="ml-auto font-display text-[18px] leading-none">{t.count}</span>}
              </span>
              <span className="min-h-[1.25rem] truncate text-[13px] font-bold text-brown-mid">{t.detail}</span>
            </Link>
          </li>
        ))}
      </ul>

      {latest.posts.length > 0 && (
        <section className="space-y-1.5">
          <h2 className="font-display text-[18px] leading-none text-brown">Latest from neighbors</h2>
          {latest.posts.map((p) => {
            const name = latest.dogs.find((d) => d.uid === p.authorUid)?.name ?? p.authorDogName;
            const label = POST_TEMPLATES[p.template].label;
            return (
              <Link
                key={p.id}
                href={`/app/pack/post/${p.id}`}
                aria-label={`${name}, ${label}: ${p.text}`}
                className="flex min-h-[50px] items-center gap-2 rounded-2xl border-2 border-brown bg-cream px-2.5 py-1 text-brown"
              >
                <Icon name={TEMPLATE_ICONS[p.template]} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-black">{name} · {label}</span>
                  <span className="block truncate text-[13px] font-bold text-brown-mid">{p.text}</span>
                </span>
                <Icon name="chevron-right" />
              </Link>
            );
          })}
        </section>
      )}
    </div>
  );
}
