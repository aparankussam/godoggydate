'use client';
// web/components/neighbarkhood/MyBarksButton.tsx
// The way to My Barks, with how much is new there, in the Neighbarkhood header
// and its collapsed bar. Mirrors mobile/components/neighbarkhood/MyBarksButton.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { loadUpdates, onTabVisible, readSeenMap, readUpdatesSeen } from '../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import { newLines } from '../../../shared/cityFeed';

/** The number on My Barks. A failed read shows none. */
export function useNewCount(uid: string | undefined): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    setCount(0);
    if (!uid) return undefined;
    let latest = 0; // a reload makes older reads stale
    const load = () => {
      const run = ++latest;
      Promise.all([getBlockedUserIds(uid), readUpdatesSeen(), readSeenMap()])
        .then(([blocked, seenAt, seen]) => loadUpdates(uid, blocked, seenAt, seen))
        .then((rows) => newLines(rows).length)
        .catch((error) => {
          console.warn('Failed to count new activity:', error);
          return 0;
        })
        .then((value) => { if (run === latest) setCount(value); });
    };
    load();
    const stop = onTabVisible(load);
    window.addEventListener(BLOCKS_CHANGED_EVENT, load);
    return () => {
      latest += 1;
      stop();
      window.removeEventListener(BLOCKS_CHANGED_EVENT, load);
    };
  }, [uid]);
  return count;
}

export default function MyBarksButton({ count }: { count: number }) {
  return (
    <Link
      href="/app/pack/mine"
      aria-label={count > 0 ? `My Barks, ${count} new` : 'My Barks'}
      className="flex min-h-[44px] flex-none items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-brown bg-cream px-3.5 text-[14px] font-black text-brown"
    >
      My Barks
      {count > 0 && (
        <span aria-hidden="true" className="h-5 min-w-[20px] rounded-[10px] bg-rose px-[5px] text-center text-[11px] font-black leading-5 text-cream">{count}</span>
      )}
    </Link>
  );
}
