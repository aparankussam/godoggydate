'use client';
// web/app/app/pack/updates/page.tsx
// Updates: replies, answers, picks and chat messages that came in, newest first.
// /app/pack/updates. Mirrors mobile/app/pack/updates.tsx; the rows and their
// wording come from updateRows in shared/cityFeed.ts.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import SignInGate from '../../../../components/SignInGate';
import { Icon } from '../../../../components/icons';
import { TEMPLATE_ICONS } from '../../../../components/neighbarkhood/templates';
import { getFirebase } from '../../../../shared/utils/firebase';
import { onAuthStateChanged } from '../../../../lib/auth';
import type { User } from '../../../../lib/auth';
import { loadUpdates, markUpdatesSeen, onTabVisible, readUpdatesSeen } from '../../../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../../../lib/blocks';
import type { UpdateRow } from '../../../../../shared/cityFeed';
import { timeAgo } from '../../../../../shared/lostDog';

function Spinner() {
  return (
    <div className="flex items-center justify-center py-24">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={36} /></span>
    </div>
  );
}

export default function UpdatesPage() {
  // undefined until auth answers.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const uid = user?.uid;
  const [rows, setRows] = useState<UpdateRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);
  // Read once per visit, so a reload keeps the unread marks.
  const seen = useRef<{ uid: string; at: Promise<number> }>();

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  // Another member: nothing on screen carries over.
  useEffect(() => setRows(null), [uid]);

  useEffect(() => onTabVisible(() => setVersion((v) => v + 1)), []);

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen.
  useEffect(() => {
    const onBlocks = () => {
      setRows(null);
      setVersion((v) => v + 1);
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  useEffect(() => {
    if (!uid) return undefined;
    let active = true; // a reload makes this read stale
    setFailed(false);
    if (seen.current?.uid !== uid) seen.current = { uid, at: readUpdatesSeen() };
    const seenBefore = seen.current.at;
    (async () => {
      try {
        const [blocked, seenAt] = await Promise.all([getBlockedUserIds(uid), seenBefore]);
        const next = await loadUpdates(uid, blocked, seenAt);
        if (!active) return;
        setRows(next);
        // Marked only once the rows are here to be shown.
        markUpdatesSeen();
      } catch (error) {
        console.warn('Failed to load Updates:', error);
        if (active) setFailed(true);
      }
    })();
    return () => { active = false; };
  }, [uid, version]);

  if (user === undefined) return <Spinner />;
  if (!user) return <SignInGate title="Sign in to see your updates" />;

  const now = Date.now();

  return (
    <div className="mx-auto min-h-screen w-full max-w-xl">
      <header className="flex h-14 items-center gap-2 px-4">
        <Link
          href="/app/pack?view=feed"
          aria-label="Back to your neighbors"
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream text-brown shadow-[0_3px_0_rgba(42,31,74,0.28)]"
        >
          <Icon name="chevron-left" size={24} />
        </Link>
        <h1 className="font-display text-[26px] leading-none text-brown">Updates</h1>
      </header>
      <div className="space-y-3 px-4 pb-10">
        {failed && (
          <div className="card space-y-2 p-4">
            <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load your updates. Check your connection and try again.</p>
            <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
          </div>
        )}
        {!rows && !failed && <Spinner />}
        {rows && rows.length === 0 && (
          <p className="card p-4 text-[15px] font-extrabold text-brown-mid">Nothing new yet. Replies and picks show up here.</p>
        )}
        {rows && rows.length > 0 && (
          <ul className="space-y-3">
            {rows.map((row) => {
              const when = timeAgo(row.atMs, now);
              return (
                <li key={row.key}>
                  <Link
                    href={row.chatId ? `/app/pack/chats/${row.chatId}` : `/app/pack/post/${row.postId}`}
                    aria-label={`${row.unread ? 'Unread. ' : ''}${row.text}, ${when}`}
                    className={`card flex min-h-[44px] items-center gap-2.5 p-4 ${row.unread ? '' : 'opacity-70'}`}
                  >
                    <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream-dark text-brown">
                      <Icon name={TEMPLATE_ICONS[row.template]} size={22} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[15px] font-black text-brown">{row.text}</span>
                      <span className="block text-[13px] font-bold text-brown-mid">{when}</span>
                    </span>
                    {row.unread && <span aria-hidden="true" className="h-3 w-3 flex-none rounded-full border-2 border-brown bg-rose" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
