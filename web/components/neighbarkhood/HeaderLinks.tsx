'use client';
// web/components/neighbarkhood/HeaderLinks.tsx
// The way to Mine and to Updates, in the Neighbarkhood header and its collapsed bar.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '../icons';
import { loadUpdates, onTabVisible, readUpdatesSeen } from '../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';

/** Whether anything under Updates is unread. A failed read shows no dot. */
export function useUnreadUpdates(uid: string | undefined): boolean {
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    setUnread(false);
    if (!uid) return undefined;
    let latest = 0; // a reload makes older reads stale
    const load = () => {
      const run = ++latest;
      Promise.all([getBlockedUserIds(uid), readUpdatesSeen()])
        .then(([blocked, seenAt]) => loadUpdates(uid, blocked, seenAt))
        .then((rows) => rows.some((r) => r.unread))
        .catch((error) => {
          console.warn('Failed to load Updates:', error);
          return false;
        })
        .then((value) => { if (run === latest) setUnread(value); });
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
  return unread;
}

export default function HeaderLinks({ unread }: { unread: boolean }) {
  return (
    <>
      <Link href="/app/pack/mine" className="flex min-h-[44px] flex-none items-center rounded-full border-2 border-brown bg-cream px-3.5 text-[14px] font-black text-brown">
        Mine
      </Link>
      <Link
        href="/app/pack/updates"
        aria-label={unread ? 'Updates, new activity' : 'Updates'}
        className="relative flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream text-brown"
      >
        <Icon name="bell" size={22} />
        {unread && <span aria-hidden="true" className="absolute right-1 top-1 h-[11px] w-[11px] rounded-full border-2 border-cream bg-rose" />}
      </Link>
    </>
  );
}
