'use client';
// web/app/app/pack/mine/page.tsx
// Mine: this member's live posts, the neighbors' posts they answered, and their
// private chats.
// /app/pack/mine. Mirrors mobile/app/pack/mine.tsx.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import PostCard, { DogPhoto } from '../../../../components/neighbarkhood/PostCard';
import SignInGate from '../../../../components/SignInGate';
import { Icon } from '../../../../components/icons';
import { getFirebase } from '../../../../shared/utils/firebase';
import { onAuthStateChanged } from '../../../../lib/auth';
import type { User } from '../../../../lib/auth';
import { loadMine, markMineSeen, onTabVisible, readMineSeen, trackPostChanges } from '../../../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../../../lib/packDayAttendees';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../../../lib/blocks';
import {
  chatOther, CITY_FEED_LIMITS, countsTowardLimit, isChatNew, isChatOpen, isPostLive, POST_TEMPLATES, shorten,
} from '../../../../../shared/cityFeed';
import type { CityChat, CityPost } from '../../../../../shared/cityFeed';

interface Loaded {
  own: CityPost[]; joined: CityPost[]; chats: CityChat[]; blocked: Set<string>; dogs: Attendee[];
  seenAt: number; // when Mine was last opened, before this visit marked it
}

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
  // Read once per visit, so a reload keeps the "New" marks.
  const seen = useRef<{ uid: string; at: Promise<number> }>();

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  // Another member: nothing on screen carries over.
  useEffect(() => setData(null), [uid]);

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
    // readMineSeen reads storage as it is called, so this is the value before the mark.
    if (seen.current?.uid !== uid) seen.current = { uid, at: readMineSeen() };
    const seenBefore = seen.current.at;
    markMineSeen();
    const saved = trackPostChanges();
    (async () => {
      try {
        const blocked = await getBlockedUserIds(uid);
        // A block made in another tab hides its posts even if the reads below fail.
        if (active) setData((d) => (d && Array.from(blocked).some((id) => !d.blocked.has(id)) ? { ...d, blocked } : d));
        const mine = await loadMine(uid, blocked);
        const joined = mine.joined.map((j) => j.post);
        const dogs = await loadDogCards(Array.from(new Set([
          ...[...mine.posts, ...joined].map((p) => p.authorUid),
          ...mine.chats.map((c) => chatOther(c, uid).uid),
        ])));
        const seenAt = await seenBefore;
        if (active) {
          setData({ own: saved.apply(mine.posts), joined: saved.apply(joined), chats: mine.chats, blocked, dogs, seenAt });
        }
      } catch (error) {
        console.warn('Failed to load Mine:', error);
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
        key={post.id} post={post} uid={user!.uid} blocked={list.blocked}
        dog={list.dogs.find((d) => d.uid === post.authorUid)}
        onChanged={(updated) => {
          // A deleted or blocked post leaves at once, even if the re-read fails.
          const next = (posts: CityPost[]) => posts.flatMap((p) => (p.id !== post.id ? [p] : updated ? [updated] : []));
          // Closing a post ends its chat, and an own close doesn't re-read.
          const end = (chats: CityChat[]) => (updated?.closedAtMs
            ? chats.map((c) => (c.id === updated.chatId && !c.endedAtMs ? { ...c, endedAtMs: updated.closedAtMs } : c))
            : chats);
          setData((d) => d && { ...d, own: next(d.own), joined: next(d.joined), chats: end(d.chats) });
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
    const fresh = isChatNew(chat, user!.uid, list.seenAt);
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
        <h1 className="font-display text-[26px] leading-none text-brown">Mine</h1>
      </header>
      <div className="space-y-3 px-4 pb-10">
        {failed && (
          <div className="card space-y-2 p-4">
            <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load your posts. Check your connection and try again.</p>
            <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
          </div>
        )}
        {!data && !failed && <Spinner />}
        {data && (
          <>
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-[24px] leading-tight text-brown">Your posts</h2>
                <p className="text-[15px] font-extrabold text-brown-mid">
                  {data.own.filter((p) => isPostLive(p, now) && !p.closedAtMs && countsTowardLimit(p)).length} of {CITY_FEED_LIMITS.maxLivePerAuthor} live posts
                </p>
              </div>
              {data.own.length === 0 ? empty('Nothing posted yet.') : data.own.map((p) => card(p, data))}
            </section>
            <section className="space-y-3">
              <h2 className="font-display text-[24px] leading-tight text-brown">You’re in</h2>
              {data.joined.length === 0 ? empty('Answer a post and it shows up here.') : data.joined.map((p) => card(p, data))}
            </section>
            <section className="space-y-3">
              <h2 className="font-display text-[24px] leading-tight text-brown">Private chats</h2>
              {data.chats.length === 0
                ? empty('When you pick someone, or someone picks you, your chat shows up here.')
                : <ul className="space-y-3">{data.chats.map((c) => chatRow(c, data))}</ul>}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
