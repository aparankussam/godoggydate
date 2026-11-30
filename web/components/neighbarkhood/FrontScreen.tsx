'use client';
// web/components/neighbarkhood/FrontScreen.tsx
// The Neighbarkhood front screen: lost dogs, one tile per kind of post with its
// live count, the way to Mine, and the latest from other members. The pinned "Bark"
// button belongs to the page (app/app/pack/page.tsx).
// Mirrors mobile/components/neighbarkhood/FrontScreen.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon, type IconName } from '../icons';
import LostAlertCard from '../LostAlertCard';
import { TEMPLATE_ICONS, TEMPLATE_ORDER } from './templates';
import {
  loadCategoryCounts, loadLatestActivity, loadLostAlerts, loadMine, onTabVisible, readMineSeen, readSeen, type CityLostAlert,
} from '../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import {
  activityLine, isChatNew, isMineNew, isTileEmpty, latestActivity, mineDetail, pickWaiting, POST_TEMPLATES, tileDetail,
} from '../../../shared/cityFeed';
import type { CategoryCounts, CityPost } from '../../../shared/cityFeed';
import { placeCityKey } from '../../../shared/places';

const ROW = 'flex min-h-[50px] items-center gap-2 rounded-2xl border-2 border-brown bg-cream px-2.5 py-1 text-brown';

export default function FrontScreen({ uid, city, state }: { uid: string; city: string | undefined; state?: string }) {
  // For the Sniff Spots tile's number of places.
  const cityKey = city && state?.trim() ? placeCityKey(city, state.trim()) : undefined;
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [latest, setLatest] = useState<{ posts: CityPost[]; dogs: Attendee[]; blocked: Set<string> }>(
    { posts: [], dogs: [], blocked: new Set() },
  );
  const [mine, setMine] = useState<{ total: number; fresh: number; waiting: boolean } | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen.
  useEffect(() => {
    const reload = () => {
      setLatest({ posts: [], dogs: [], blocked: new Set() });
      setLost([]);
      setCounts(null);
      setMine(null);
      setVersion((v) => v + 1);
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, reload);
  }, []);

  // Answers and replies arrive while the tab is in the background.
  useEffect(() => onTabVisible(() => setVersion((v) => v + 1)), []);

  useEffect(() => {
    if (!city) return undefined;
    let active = true;
    setFailed(false);
    (async () => {
      try {
        const blocked = await getBlockedUserIds(uid);
        // On its own, so a failed count never hides a lost dog.
        void loadLostAlerts(city, blocked).then((alerts) => { if (active) setLost(alerts); });
        // A block made in another tab hides its posts even if the reads below fail.
        if (active) setLatest((l) => ({ ...l, blocked, posts: l.posts.filter((p) => !blocked.has(p.authorUid)) }));
        // Also on its own: without it the row shows its plain wording, never an old count.
        void Promise.all([loadMine(uid, blocked), readMineSeen()])
          .then(([m, seenAt]) => {
            const items = [...m.posts, ...m.joined.map((j) => j.post)];
            if (!active) return;
            setMine({
              total: items.length + m.chats.length,
              fresh: items.filter((p) => isMineNew(p, uid, seenAt, blocked)).length
                + m.chats.filter((c) => isChatNew(c, uid, seenAt)).length,
              waiting: m.posts.some((p) => pickWaiting(p, Date.now())),
            });
          })
          .catch((error) => {
            console.warn('Failed to load Mine:', error);
            if (active) setMine(null);
          });
        const [nextCounts, posts] = await Promise.all([
          readSeen().then((seen) => loadCategoryCounts(city, uid, seen, blocked, cityKey)),
          loadLatestActivity(city, uid, blocked),
        ]);
        const dogs = await loadDogCards(posts.map((p) => p.authorUid));
        if (!active) return;
        setCounts(nextCounts);
        setLatest({ posts, dogs, blocked });
      } catch (error) {
        console.warn('Failed to load Neighbarkhood:', error);
        if (active) setFailed(true);
      }
    })();
    return () => { active = false; };
  }, [uid, city, cityKey, version]);

  if (!city) {
    return (
      <div className="card space-y-3 p-4">
        <p className="text-[15px] font-extrabold text-brown-mid">Add your city to your dog’s profile to see what’s happening nearby.</p>
        <Link href="/app/profile" className="btn-secondary inline-flex min-h-[44px] items-center">Go to my dog’s profile</Link>
      </div>
    );
  }

  const newTotal = counts ? TEMPLATE_ORDER.reduce((n, k) => n + counts.byTemplate[k].newCount, 0) : 0;
  const tiles: Array<{ type: string; label: string; icon: IconName; count?: number; empty: boolean; detail: string }> = [
    {
      type: 'all', label: 'All', icon: 'view-grid', count: counts?.all, empty: counts?.all === 0,
      detail: !counts ? '' : counts.all === 0 ? 'Nothing yet' : newTotal > 0 ? `${newTotal} new` : 'Nothing new',
    },
    ...TEMPLATE_ORDER.map((k) => {
      const c = counts?.byTemplate[k];
      return {
        type: k, label: POST_TEMPLATES[k].label, icon: TEMPLATE_ICONS[k], count: c?.count,
        empty: !!c && isTileEmpty(k, c.count, c.places),
        detail: c ? tileDetail(k, c.count, c.newCount, c.newest, Date.now(), c.places) : '',
      };
    }),
  ];

  const detail = mineDetail(mine?.total ?? 0, mine?.fresh ?? 0, mine?.waiting ?? false);

  return (
    <div className="space-y-3">
      {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} compact />)}
      {failed && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load your neighbors’ posts.</p>
          <button type="button" className="chip min-h-[44px] px-4" onClick={() => setVersion((v) => v + 1)}>Try again</button>
        </div>
      )}
      <Link href="/app/pack/mine" aria-label={`Mine, ${detail}`} className={ROW}>
        <Icon name="account-circle" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-black">Mine</span>
          <span className="block truncate text-[13px] font-bold text-brown-mid">{detail}</span>
        </span>
        <Icon name="chevron-right" />
      </Link>
      <ul className="grid grid-cols-2 gap-2">
        {tiles.map((t) => (
          <li key={t.type} className="min-w-0">
            <Link
              href={`/app/pack/city/${t.type}`}
              aria-label={t.count === undefined ? t.label : `${t.label}, ${t.count} ${t.count === 1 ? 'post' : 'posts'}, ${t.detail}`}
              className={`flex h-full min-h-[58px] flex-col justify-center rounded-2xl border-2 border-brown bg-cream px-2.5 py-1.5 text-brown ${t.empty ? 'border-dashed' : ''}`}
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
            const activity = latestActivity(p, latest.blocked);
            if (!activity) return null;
            // A replier's name comes with the reply; the author's from their dog card.
            const name = (activity.kind !== 'replied' && latest.dogs.find((d) => d.uid === p.authorUid)?.name) || activity.actorName;
            const line = `${activityLine(activity.kind, name)} · ${POST_TEMPLATES[p.template].label}`;
            return (
              <Link key={p.id} href={`/app/pack/post/${p.id}`} aria-label={`${line}: ${activity.text}`} className={ROW}>
                <Icon name={TEMPLATE_ICONS[p.template]} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-black">{line}</span>
                  <span className="block truncate text-[13px] font-bold text-brown-mid">{activity.text}</span>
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
