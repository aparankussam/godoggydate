'use client';
// web/components/discover/Strips.tsx
// The two sideways strips on the Discover landing: "Fresh barks" from the city,
// and "New toys" from the Playroom. Mirrors mobile/components/discover/Strips.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { POST_TEMPLATES, type CityPost } from '../../../shared/cityFeed';
import { TAG_COLORS, TYPE_TONE, tagTime } from '../../../shared/postCards';
import { CHARM_LIST, charmLabel } from '../../../shared/charms';
import { barklePlayed, toyStrip } from '../../../shared/discoverLanding';
import { puzzleNumberForDate } from '../../../shared/barkle';
import { barkleStreak, normalizeBarkle, progressKeys, type BarkleHistory } from '../../../shared/progress';
import { CHARM_PAGES, useCharms } from '../../lib/charms';
import { trackEvent } from '../../lib/analytics';

const ROW = 'flex snap-x gap-2.5 overflow-x-auto pb-2 pt-1';
const CARD = 'flex shrink-0 snap-start flex-col overflow-hidden rounded-2xl border-2 border-brown bg-cream text-brown';

function Heading({ id, title, href, link }: { id: string; title: string; href?: string; link?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id={id} className="font-display text-[22px] leading-none">{title}</h2>
      {href && <Link href={href} className="flex min-h-[44px] items-center text-[13px] font-black underline underline-offset-2">{link}</Link>}
    </div>
  );
}

export function FreshBarks({ barks }: { barks: CityPost[] }) {
  const now = Date.now();
  if (barks.length === 0) return null;
  return (
    <section aria-labelledby="fresh-barks" className="mt-5">
      <Heading id="fresh-barks" title="Fresh barks" href="/app/pack?view=feed&filter=all" link="See all" />
      <ul className={ROW}>
        {barks.map((post) => {
          const tone = TAG_COLORS[TYPE_TONE[post.template]];
          const left = tagTime(post.expiresAtMs, now);
          return (
            <li key={post.id} className="flex">
              <Link href={`/app/pack/post/${post.id}`} onClick={() => trackEvent('discover_fresh_bark_click')} className={`${CARD} w-[200px]`}>
                <span className="px-3 py-1 text-[12px] font-black" style={{ backgroundColor: tone.bg, color: tone.text }}>
                  {POST_TEMPLATES[post.template].label}{left ? ` · ${left}` : ''}
                </span>
                <span className="line-clamp-2 px-3 pt-2 text-[14px] leading-[1.4]">{post.text}</span>
                <span className="mt-auto truncate px-3 pb-2 pt-1 text-[12px] font-black text-brown-mid">{post.authorDogName}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function readBarkle(uid: string): BarkleHistory | undefined {
  try {
    return normalizeBarkle(JSON.parse(window.localStorage.getItem(progressKeys.barkleHistory(uid)) ?? 'null'));
  } catch {
    return undefined;
  }
}

export function NewToys({ uid, dogName }: { uid: string; dogName: string }) {
  const { earned, earn } = useCharms(uid);
  const [history, setHistory] = useState<BarkleHistory | undefined>(undefined);
  useEffect(() => { setHistory(readBarkle(uid)); }, [uid]);

  const puzzle = puzzleNumberForDate();
  const streak = barkleStreak(history, puzzle).current;
  const { title, cards } = toyStrip(CHARM_LIST, earned, barklePlayed(history, puzzle));
  const open = (id: string) => () => {
    trackEvent('playroom_card_open', { feature: id, via: 'discover' });
    earn(id);
  };

  return (
    <section aria-labelledby="new-toys" className="mt-5">
      <Heading id="new-toys" title={title} />
      <ul className={ROW}>
        {cards.map((card) => {
          const id = card.kind === 'playroom' ? 'playroom' : card.toy.id;
          const label = card.kind === 'playroom' ? 'See the Playroom' : charmLabel(card.toy, dogName);
          const sub = card.kind !== 'barkle' ? null
            : card.done ? 'Back tomorrow' : streak > 0 ? `${streak}-day streak` : 'Today’s puzzle';
          return (
            <li key={id} className="flex">
              <Link
                href={card.kind === 'playroom' ? '/app/fun' : CHARM_PAGES[id] ?? `/app/fun/${id}`}
                onClick={card.kind === 'playroom' ? undefined : open(id)}
                className={`${CARD} relative min-h-[96px] w-[112px] items-center justify-center gap-1 px-2 py-2.5 text-center`}
              >
                {card.kind === 'toy' && card.isNew && (
                  <span className="absolute right-1 top-1 rounded-full bg-primary px-1.5 text-[10px] font-black text-brown">New</span>
                )}
                <span aria-hidden="true" className="text-[26px] leading-none">{card.kind === 'playroom' ? '🎾' : card.toy.emoji}</span>
                <span className="text-[13px] font-black leading-tight">{label}</span>
                {sub && <span className="text-[11px] font-bold leading-tight text-brown-mid">{sub}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
