'use client';
// web/components/neighbarkhood/MyBarks.tsx
// The My Barks filter in four tabs: this member's live posts, the neighbors'
// posts they answered, their private chats, and their own ended posts.
// The tab lives in ?tab=. Mirrors mobile/components/neighbarkhood/MyBarks.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import PostCard, { DogPhoto } from './PostCard';
import FeedTabs from './FeedTabs';
import { Icon } from '../icons';
import { loadMine, loadOwnPosts, readSeenMap, readUpdatesSeen, trackPostChanges, updatesFor } from '../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import {
  chatOther, CITY_FEED_LIMITS, countsTowardLimit, isChatOpen, asPastView, isOpenPost, newByTab, newLines, orderOwnPosts, POST_TEMPLATES,
  shorten, splitOwnPosts,
} from '../../../shared/cityFeed';
import type { CityChat, CityPost, UpdateRow } from '../../../shared/cityFeed';

interface Loaded {
  /** All this member's posts, live and ended; the tabs split them. */
  own: CityPost[];
  joined: CityPost[]; chats: CityChat[]; blocked: Set<string>; dogs: Attendee[];
  lines: UpdateRow[] | null; // what's new; null when it couldn't be read
}

const TABS = [
  { id: 'mine', label: 'My Barks' },
  { id: 'rebarks', label: 'Re-barks' },
  { id: 'private', label: 'Private Barks' },
  { id: 'past', label: 'Past Barks' },
] as const;

const NEW_BADGE = 'flex-none rounded-full border-2 border-brown bg-cream px-2.5 py-0.5 text-[13px] font-black text-brown';

/** `reloadToken`: a new one reads everything again. */
export default function MyBarks({ uid, reloadToken }: { uid: string; reloadToken: number }) {
  const asked = useSearchParams().get('tab');
  const tab = TABS.find((t) => t.id === asked)?.id ?? 'mine';
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen.
  useEffect(() => {
    const onBlocks = () => {
      setData(null);
      reload();
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  useEffect(() => {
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
        const { posts: shown, past } = splitOwnPosts(everything, Date.now());
        const dogs = await loadDogCards(Array.from(new Set([
          uid,
          ...joined.map((p) => p.authorUid),
          ...mine.chats.map((c) => chatOther(c, uid).uid),
        ])));
        if (active) {
          setData({ own: saved.apply([...shown, ...past]), joined: saved.apply(joined), chats: mine.chats, lines, blocked, dogs });
        }
      } catch (error) {
        console.warn('Failed to load My Barks:', error);
        if (active) setFailed(true);
      } finally {
        saved.stop();
      }
    })();
    return () => { active = false; };
  }, [uid, version, reloadToken]);

  const failure = failed && (
    <div className="card space-y-2 p-4">
      <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load your posts. Check your connection and try again.</p>
      <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
    </div>
  );
  if (!data) {
    return failure || (
      <div className="flex items-center justify-center py-8">
        <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={32} /></span>
      </div>
    );
  }

  const now = Date.now();
  const own = data.own.filter((p) => isOpenPost(p, now));
  const past = data.own.filter((p) => !isOpenPost(p, now))
    .sort((a, b) => (b.closedAtMs || b.expiresAtMs) - (a.closedAtMs || a.expiresAtMs));
  const joined = data.joined.filter((p) => isOpenPost(p, now) && !data.blocked.has(p.authorUid))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
  const chats = data.chats.filter((c) => !data.blocked.has(chatOther(c, uid).uid));
  // A post closed on this screen has nothing left to say.
  const ended = new Set(past.map((p) => p.id));
  const lines = (data.lines ?? []).filter((l) => !l.postId || !ended.has(l.postId));
  const fresh = newByTab(lines);
  const newPosts = new Set(lines.flatMap((l) => l.postId ?? []));
  const newChats = new Set(lines.flatMap((l) => l.chatId ?? []));
  const live = own.filter(countsTowardLimit).length;

  function card(post: CityPost) {
    return (
      <div key={post.id} className="space-y-1.5">
        {newPosts.has(post.id) && <span className={`inline-block ${NEW_BADGE}`}>New</span>}
        <PostCard
          post={post} uid={uid} blocked={data!.blocked} compact
          dog={data!.dogs.find((d) => d.uid === post.authorUid)}
          onChanged={(updated) => {
            // A deleted or blocked post leaves at once, even if the re-read fails.
            const next = (posts: CityPost[]) => posts.flatMap((p) => (p.id !== post.id ? [p] : updated ? [updated] : []));
            // Closing a post ends its chat, and an own close doesn't re-read.
            const end = (rows: CityChat[]) => (updated?.closedAtMs
              ? rows.map((c) => (c.id === updated.chatId && !c.endedAtMs ? { ...c, endedAtMs: updated.closedAtMs } : c))
              : rows);
            setData((d) => d && { ...d, own: next(d.own), joined: next(d.joined), chats: end(d.chats) });
            // Re-read for that, or an answer that may be withdrawn.
            if (!updated || updated.authorUid !== uid) reload();
          }}
        />
      </div>
    );
  }

  function chatRow(chat: CityChat) {
    const other = chatOther(chat, uid);
    const dog = data!.dogs.find((d) => d.uid === other.uid);
    const name = dog?.name ?? other.dogName;
    const status = isChatOpen(chat, Date.now()) ? 'Open' : 'Closed';
    const isNew = newChats.has(chat.id);
    const last = chat.lastMessage;
    return (
      <Link
        key={chat.id}
        href={`/app/pack/chats/${chat.id}`}
        aria-label={`Private chat with ${name}, ${status}${isNew ? ', New' : ''}`}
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
        {isNew && <span className={NEW_BADGE}>New</span>}
      </Link>
    );
  }

  const empty = (text: string) => <p className="card p-4 text-[15px] font-extrabold text-brown-mid">{text}</p>;

  return (
    <>
      {failure}
      {data.lines === null && (
        <div className="card space-y-2 p-4">
          <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load what’s new.</p>
          <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
        </div>
      )}
      <FeedTabs
        tabs={TABS.map((t) => ({ ...t, count: (t.id !== 'past' && fresh[t.id]) || undefined }))}
        selected={tab}
        onSelect={(id) => window.history.replaceState(null, '', `/app/pack?view=feed&filter=mine&tab=${id}`)}
      />
      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label} className="space-y-3">
        {tab === 'mine' && (
          <>
            <p className="text-[15px] font-extrabold text-brown-mid">{live} of {CITY_FEED_LIMITS.maxLivePerAuthor} live posts</p>
            {own.length === 0 ? empty('Nothing posted yet.') : orderOwnPosts(own, newPosts, now).map(card)}
          </>
        )}
        {tab === 'rebarks' && (joined.length === 0 ? empty('Answer a post and it shows up here.') : joined.map(card))}
        {tab === 'private' && (chats.length === 0 ? empty('When you pick someone, or someone picks you, your chat shows up here.') : chats.map(chatRow))}
        {tab === 'past' && (past.length === 0 ? empty('Nothing here yet.') : past.map((post) => (
          <div key={post.id} className="space-y-2">
            {card(asPastView(post))}
            {chats.filter((c) => c.postId === post.id).map(chatRow)}
          </div>
        )))}
      </div>
    </>
  );
}
