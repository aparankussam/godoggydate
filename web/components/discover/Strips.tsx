'use client';
// web/components/discover/Strips.tsx
// Under Today's drop on the Discover landing: one fresh bark from the city, and
// one new toy from the Playroom. Mirrors mobile/components/discover/Strips.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { POST_TEMPLATES, type CityPost } from '../../../shared/cityFeed';
import { TAG_COLORS, TYPE_TONE, tagTime } from '../../../shared/postCards';
import { CHARM_LIST, charmLabel } from '../../../shared/charms';
import { barklePlayed, oneToy, pickBark, seeAllBarks } from '../../../shared/discoverLanding';
import { puzzleNumberForDate } from '../../../shared/barkle';
import { barkleStreak, normalizeBarkle, progressKeys, type BarkleHistory } from '../../../shared/progress';
import { CHARM_PAGES, useCharms } from '../../lib/charms';
import { trackEvent } from '../../lib/analytics';

const CARD = 'mt-1 flex w-full flex-col overflow-hidden rounded-2xl border-2 border-brown bg-cream text-brown';

function Heading({ id, title, href, link }: { id: string; title: string; href: string; link: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id={id} className="font-display text-[22px] leading-none">{title}</h2>
      <Link href={href} className="flex min-h-[44px] items-center text-[13px] font-black underline underline-offset-2">{link}</Link>
    </div>
  );
}

export function FreshBarks({ barks, capped, uid }: { barks: CityPost[]; capped: boolean; uid: string }) {
  const post = pickBark(barks, uid);
  if (!post) return null;
  const tone = TAG_COLORS[TYPE_TONE[post.template]];
  const left = tagTime(post.expiresAtMs, Date.now());
  return (
    <section aria-labelledby="fresh-barks" className="mt-5">
      <Heading id="fresh-barks" title="Fresh barks" href="/app/pack?view=feed&filter=all" link={seeAllBarks(barks.length, capped)} />
      <Link href={`/app/pack/post/${post.id}`} onClick={() => trackEvent('discover_fresh_bark_click')} className={CARD}>
        <span className="px-3 py-1 text-[12px] font-black" style={{ backgroundColor: tone.bg, color: tone.text }}>
          {POST_TEMPLATES[post.template].label}{left ? ` · ${left}` : ''}
        </span>
        <span className="line-clamp-2 px-3 pt-2 text-[14px] leading-[1.4] [overflow-wrap:anywhere]">{post.text}</span>
        <span className="truncate px-3 pb-2 pt-1 text-[12px] font-black text-brown-mid">{post.authorDogName}</span>
      </Link>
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
  const pick = oneToy(CHARM_LIST, earned, barklePlayed(history, puzzle));
  if (!pick) return null;
  const { kind, toy } = pick;
  const streak = barkleStreak(history, puzzle).current;

  return (
    <section aria-labelledby="new-toys" className="mt-5">
      <Heading id="new-toys" title="New toys" href="/app/fun" link="See all" />
      <Link
        href={CHARM_PAGES[toy.id] ?? `/app/fun/${toy.id}`}
        onClick={() => {
          trackEvent('playroom_card_open', { feature: toy.id, via: 'discover' });
          earn(toy.id);
        }}
        className={`${CARD} min-h-[64px] !flex-row items-center gap-3 px-3 py-2.5`}
      >
        <span aria-hidden="true" className="text-[26px] leading-none">{toy.emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-black leading-tight">{charmLabel(toy, dogName)}</span>
          {kind === 'barkle' && <span className="block text-[12px] font-bold text-brown-mid">{streak > 0 ? `${streak}-day streak` : 'Today’s puzzle'}</span>}
        </span>
        {kind === 'toy' && <span className="rounded-full bg-primary px-2 text-[11px] font-black text-brown">New</span>}
      </Link>
    </section>
  );
}
