'use client';
// web/app/app/pack/mine/page.tsx
// My Barks: what's new, this member's live posts, then the neighbors' posts they
// answered, their private chats and their past posts.
// /app/pack/mine. Mirrors mobile/app/pack/mine.tsx.

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import PostCard, { DogPhoto } from '../../../../components/neighbarkhood/PostCard';
import SignInGate from '../../../../components/SignInGate';
import { TEMPLATE_ICONS } from '../../../../components/neighbarkhood/templates';
import { Icon } from '../../../../components/icons';
import { getFirebase } from '../../../../shared/utils/firebase';
import { onAuthStateChanged } from '../../../../lib/auth';
import type { User } from '../../../../lib/auth';
import { loadMine, loadOwnPosts, onTabVisible, readSeenMap, readUpdatesSeen, trackPostChanges, updatesFor } from '../../../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../../../lib/packDayAttendees';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../../../lib/blocks';
import {
  chatOther, CITY_FEED_LIMITS, countsTowardLimit, isChatOpen, isPostLive, newLines, orderOwnPosts, POST_TEMPLATES, shorten,
  splitOwnPosts,
} from '../../../../../shared/cityFeed';
import type { CityChat, CityPost, UpdateRow } from '../../../../../shared/cityFeed';
import { timeAgo } from '../../../../../shared/lostDog';

interface Loaded {
  own: CityPost[]; joined: CityPost[]; past: CityPost[]; chats: CityChat[]; blocked: Set<string>; dogs: Attendee[];
  lines: UpdateRow[] | null; // what's new; null when it couldn't be read
}

/** "Your posts" listed before "See all". */
const OWN_SHOWN = 2;
type Fold = 'joined' | 'chats' | 'past';

function Spinner() {
  return (
    <div className="flex items-center justify-center py-24">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={36} /></span>
    </div>
  );
}

export default function MinePage() {
  // undefined until auth answers.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const uid = user?.uid;
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);
  const [allOwn, setAllOwn] = useState(false);
  const [open, setOpen] = useState<Partial<Record<Fold, boolean>>>({});

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  // Another member: nothing on screen carries over.
  useEffect(() => { setData(null); setAllOwn(false); setOpen({}); }, [uid]);

  useEffect(() => onTabVisible(() => setVersion((v) => v + 1)), []);

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen.
  useEffect(() => {
    const onBlocks = () => {
      setData(null);
      setVersion((v) => v + 1);
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  useEffect(() => {
    if (!uid) return undefined;
    let active = true; // a reload makes this read stale
    setFailed(false);
    const saved = trackPostChanges();
    (async () => {
      try {
        const blocked = await getBlockedUserIds(uid);
        // A block made in another tab hides its posts even if the reads below fail.
        if (active) setData((d) => (d && Array.from(blocked).some((id) => !d.blocked.has(id)) ? { ...d, blocked } : d));
        const [mine, everything] = await Promise.all([loadMine(uid, blocked), loadOwnPosts(uid)]);
        const joined = mine.joined.map((j) => j.post);
        // On its own: a failed read of what's new never hides your posts.
        const lines = await Promise.all([readUpdatesSeen(), readSeenMap()])
          .then(([seenAt, seen]) => updatesFor(uid, blocked, mine, seenAt, seen))
          .then(newLines)
          .catch((error) => { console.warn('Failed to load what is new:', error); return null; });
        // Closed ones too, from the moment they close.
        const now = Date.now();
        const { posts: shown, past } = splitOwnPosts(everything, now);
        const ended = [...shown.filter((p) => p.closedAtMs > 0), ...past];
        const dogs = await loadDogCards(Array.from(new Set([
          uid,
          ...joined.map((p) => p.authorUid),
          ...mine.chats.map((c) => chatOther(c, uid).uid),
        ])));
        if (active) {
          setData({ own: saved.apply(mine.posts), joined: saved.apply(joined), past: saved.apply(ended), chats: mine.chats, lines, blocked, dogs });
        }
      } catch (error) {
        console.warn('Failed to load My Barks:', error);
        if (active) setFailed(true);
      } finally {
        saved.stop();
      }
    })();
    return () => { active = false; };
  }, [uid, version]);

  if (user === undefined) return <Spinner />;
  if (!user) return <SignInGate title="Sign in to see your posts" />;

  function card(post: CityPost, list: Loaded) {
    return (
      <PostCard
        key={post.id} post={post} uid={user!.uid} blocked={list.blocked} compact
        dog={list.dogs.find((d) => d.uid === post.authorUid)}
        onChanged={(updated) => {
          // A deleted or blocked post leaves at once, even if the re-read fails.
          const next = (posts: CityPost[]) => posts.flatMap((p) => (p.id !== post.id ? [p] : updated ? [updated] : []));
          // Closing a post ends its chat, and an own close doesn't re-read.
          const end = (chats: CityChat[]) => (updated?.closedAtMs
            ? chats.map((c) => (c.id === updated.chatId && !c.endedAtMs ? { ...c, endedAtMs: updated.closedAtMs } : c))
            : chats);
          setData((d) => d && { ...d, own: next(d.own), joined: next(d.joined), past: next(d.past), chats: end(d.chats) });
          // Re-read for that, or an answer that may be withdrawn.
          // An own post just closed stays on screen with its outcome until the next visit.
          if (!updated || updated.authorUid !== user!.uid) reload();
        }}
      />
    );
  }

  function chatRow(chat: CityChat, list: Loaded) {
    const other = chatOther(chat, user!.uid);
    if (list.blocked.has(other.uid)) return null;
    const dog = list.dogs.find((d) => d.uid === other.uid);
    const name = dog?.name ?? other.dogName;
    const status = isChatOpen(chat, Date.now()) ? 'Open' : 'Closed';
    const fresh = !!list.lines?.some((l) => l.chatId === chat.id);
    const last = chat.lastMessage;
    return (
      <li key={chat.id}>
        <Link
          href={`/app/pack/chats/${chat.id}`}
          aria-label={`Private chat with ${name}, ${status}${fresh ? ', New' : ''}`}
          className="card flex min-h-[44px] items-center gap-2.5 p-4"
        >
          <DogPhoto dog={dog} />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-[16px] font-black text-brown">{name}</span>
            <span className="block text-[14px] font-bold text-brown-mid">{POST_TEMPLATES[chat.template].label} · {status}</span>
            <span className="block truncate text-[13px] font-bold text-brown-mid">
              {last ? `${last.dogName}: ${shorten(last.text, 60)}` : 'No messages yet'}
            </span>
          </span>
          {fresh && <span className="flex-none rounded-full border-2 border-brown px-2.5 py-0.5 text-[13px] font-black text-brown">New</span>}
        </Link>
      </li>
    );
  }

  const now = Date.now();
  const empty = (text: string) => <p className="card p-4 text-[15px] font-extrabold text-brown-mid">{text}</p>;

  /** A row that opens its list in place. */
  function fold(key: Fold, title: string, n: number | undefined, children: ReactNode) {
    const shown = !!open[key];
    return (
      <section className="space-y-3">
        <h2>
          <button
            type="button" aria-expanded={shown} onClick={() => setOpen((o) => ({ ...o, [key]: !shown }))}
            className="card flex min-h-[48px] w-full items-center gap-2 px-4 py-2 text-left font-display text-[20px] leading-tight text-brown"
          >
            <span className="min-w-0 flex-1">{title}</span>
            {n !== undefined && <span>{n}</span>}
            <Icon name={shown ? 'chevron-up' : 'chevron-right'} size={22} />
          </button>
        </h2>
        {shown && children}
      </section>
    );
  }

  function body(list: Loaded) {
    // A post closed on this screen has nothing left to say.
    const closed = new Set(list.own.filter((p) => p.closedAtMs > 0).map((p) => p.id));
    const lines = (list.lines ?? []).filter((l) => !l.postId || !closed.has(l.postId));
    const newIds = new Set(lines.flatMap((l) => l.postId ?? []));
    const own = orderOwnPosts(list.own, newIds, now);
    const live = list.own.filter((p) => isPostLive(p, now) && !p.closedAtMs && countsTowardLimit(p)).length;
    return (
      <>
        {list.lines === null && (
          <div className="card space-y-2 p-4">
            <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load what’s new.</p>
            <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
          </div>
        )}
        {lines.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-display text-[24px] leading-tight text-brown">New</h2>
            <ul className="space-y-2">
              {lines.map((row) => {
                const when = timeAgo(row.atMs, now);
                return (
                  <li key={row.key}>
                    <Link
                      href={row.chatId ? `/app/pack/chats/${row.chatId}` : `/app/pack/post/${row.postId}`}
                      aria-label={`${row.text}, ${when}`}
                      className="card flex min-h-[44px] items-center gap-2.5 p-3"
                    >
                      <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream-dark text-brown">
                        <Icon name={TEMPLATE_ICONS[row.template]} size={22} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-[15px] font-black text-brown">{row.text}</span>
                        <span className="block text-[13px] font-bold text-brown-mid">{when}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 className="font-display text-[24px] leading-tight text-brown">Your posts</h2>
            <p className="text-[15px] font-extrabold text-brown-mid">{live} of {CITY_FEED_LIMITS.maxLivePerAuthor} live posts</p>
          </div>
          {own.length === 0 ? empty('Nothing posted yet.') : (allOwn ? own : own.slice(0, OWN_SHOWN)).map((p) => card(p, list))}
          {!allOwn && own.length > OWN_SHOWN && (
            <button type="button" className="chip min-h-[44px] px-4" onClick={() => setAllOwn(true)}>See all {own.length}</button>
          )}
        </section>
        {fold('joined', 'Posts you joined', list.joined.length,
          list.joined.length === 0 ? empty('Answer a post and it shows up here.') : <div className="space-y-3">{list.joined.map((p) => card(p, list))}</div>)}
        {fold('chats', 'Private chats', list.chats.length,
          list.chats.length === 0
            ? empty('When you pick someone, or someone picks you, your chat shows up here.')
            : <ul className="space-y-3">{list.chats.map((c) => chatRow(c, list))}</ul>)}
        {fold('past', 'Past posts', undefined,
          list.past.length === 0 ? empty('Nothing here yet.') : <div className="space-y-3">{list.past.map((p) => card(p, list))}</div>)}
      </>
    );
  }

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
        <h1 className="font-display text-[26px] leading-none text-brown">My Barks</h1>
      </header>
      <div className="space-y-3 px-4 pb-10">
        {failed && (
          <div className="card space-y-2 p-4">
            <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load your posts. Check your connection and try again.</p>
            <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
          </div>
        )}
        {!data && !failed && <Spinner />}
        {data && body(data)}
      </div>
    </div>
  );
}
