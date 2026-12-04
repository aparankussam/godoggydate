'use client';
// web/components/neighbarkhood/OwnPostsLine.tsx
// One line about your own live posts of a kind; they are listed in My Barks.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '../icons';
import { loadOwnPosts, onPostChanged } from '../../lib/cityFeed';
import { applyPostChanges, isPostLive } from '../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../shared/cityFeed';

export default function OwnPostsLine({ uid, template, version }: { uid: string; template?: PostTemplate; version: number }) {
  const [own, setOwn] = useState<CityPost[]>([]);

  useEffect(() => onPostChanged((id, post) => setOwn((o) => applyPostChanges(o, new Map([[id, post]])))), []);

  useEffect(() => setOwn([]), [uid]);

  useEffect(() => {
    let active = true;
    loadOwnPosts(uid)
      .then((posts) => { if (active) setOwn(posts); })
      .catch((error) => console.warn('Failed to load your posts:', error));
    return () => { active = false; };
  }, [uid, version]);

  const now = Date.now();
  const n = own.filter((p) => (!template || p.template === template) && !p.closedAtMs && isPostLive(p, now)).length;
  if (n === 0) return null;
  return (
    <Link href="/app/pack?view=feed&filter=mine" className="card flex min-h-[44px] items-center justify-between gap-2 px-4 py-2 text-[15px] font-black text-brown">
      {n === 1 ? 'You have 1 post here' : `You have ${n} posts here`}
      <Icon name="chevron-right" size={20} />
    </Link>
  );
}
