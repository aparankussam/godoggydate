'use client';
// web/components/neighbarkhood/FilterFeed.tsx
// The open posts under a Neighbarkhood tile, your own included: All with its
// pinned safety posts, one type a page at a time, or Walkies and Sitter Swap in
// tabs. Give it key={filter}, so one filter's read never lands under another.
// Mirrors mobile/components/neighbarkhood/FilterFeed.tsx.

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import PostCard from './PostCard';
import MorePosts from './MorePosts';
import FeedTabs from './FeedTabs';
import { usePostPages } from './usePostPages';
import { Icon } from '../icons';
import { loadAllOfType, onPostChanged, onTabVisible, trackPostChanges } from '../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { allFeed, applyPostChanges, feedTabs, filterTitle, openingTab, PINNED_TEMPLATES, POST_TEMPLATES } from '../../../shared/cityFeed';
import type { CityPost, FeedFilter, PostTemplate } from '../../../shared/cityFeed';

interface Props {
  filter: Exclude<FeedFilter, 'mine'>;
  uid: string;
  city: string;
  /** Opens the post form on a type; without it (an unfinished profile) none is offered. */
  onPost?: (template: PostTemplate) => void;
  /** A post was deleted or found gone, so the tiles' counts are out of date. */
  onReload: () => void;
}

const QUIET: PostTemplate[] = ['walk_buddy', 'ask', 'free_lend'];
const NO_TYPES: readonly PostTemplate[] = [];
const TABBED = { walk_buddy: ['walk_buddy'], sitter_swap: ['sitter_swap'] } as const;

export default function FilterFeed({ filter, ...rest }: Props) {
  if (filter === 'walk_buddy' || filter === 'sitter_swap') return <Tabbed filter={filter} {...rest} />;
  return <Paged filter={filter} {...rest} />;
}

interface Loaded { posts: CityPost[]; blocked: Set<string>; dogs: Attendee[] }

/** Every open post of these types: for tab counts and pins, which a first page can't give. */
function useTypePosts(uid: string, city: string, types: readonly PostTemplate[]) {
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => onTabVisible(reload), [reload]);

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen.
  useEffect(() => {
    const onBlocks = () => { setData(null); reload(); };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, [reload]);

  useEffect(() => onPostChanged((id, post) => {
    setData((d) => d && { ...d, posts: applyPostChanges(d.posts, new Map([[id, post]])) });
  }), []);

  useEffect(() => {
    if (types.length === 0) return undefined;
    let active = true; // a reload makes this read stale
    setFailed(false);
    const saved = trackPostChanges();
    (async () => {
      try {
        const blocked = await getBlockedUserIds(uid);
        // A block made in another tab hides its posts even if the reads below fail.
        if (active) setData((d) => d && { ...d, blocked });
        const posts = (await Promise.all(types.map((t) => loadAllOfType(city, t, blocked)))).flat();
        const dogs = await loadDogCards(Array.from(new Set(posts.map((p) => p.authorUid))));
        if (active) setData({ posts: saved.apply(posts), blocked, dogs });
      } catch (error) {
        console.warn('Failed to load posts:', error);
        if (active) setFailed(true);
      } finally {
        saved.stop();
      }
    })();
    return () => { active = false; };
  }, [uid, city, types, version]);

  return { data, failed, reload };
}

function Spinner() {
  return (
    <div className="flex items-center justify-center py-8">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={32} /></span>
    </div>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="card space-y-2 p-4">
      <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load these posts. Check your connection and try again.</p>
      <button type="button" className="chip min-h-[44px] px-4" onClick={onRetry}>Try again</button>
    </div>
  );
}

function Empty({ filter, onPost }: Pick<Props, 'filter' | 'onPost'>) {
  const types = filter === 'all' ? QUIET : [filter];
  return (
    <div className="card space-y-2 p-4">
      <p className="font-display text-[20px] leading-tight text-brown">{filterTitle(filter)}: be the first to bark</p>
      {onPost ? (
        <div className="flex flex-wrap gap-2">
          {types.map((t) => (
            <button key={t} type="button" className="chip min-h-[44px] px-4" onClick={() => onPost(t)}>
              {filter === 'all' ? POST_TEMPLATES[t].label : 'Bark to your neighbors'}
            </button>
          ))}
        </div>
      ) : <p className="text-[15px] font-extrabold text-brown-mid">Finish your dog’s profile to post to your neighbors.</p>}
    </div>
  );
}

function Tabbed({ filter, uid, city, onPost, onReload }: Omit<Props, 'filter'> & { filter: 'walk_buddy' | 'sitter_swap' }) {
  const { data, failed, reload } = useTypePosts(uid, city, TABBED[filter]);
  const [chosen, setChosen] = useState<string | null>(null);
  const tabs = feedTabs(filter, data?.posts.filter((p) => !data.blocked.has(p.authorUid)) ?? [], Date.now());
  const opening = openingTab(tabs);

  // Settled by the first read, so a post closing later doesn't move the reader.
  useEffect(() => { if (data) setChosen((c) => c ?? opening); }, [data, opening]);

  if (!data) return failed ? <Failed onRetry={reload} /> : <Spinner />;
  const tab = tabs.find((t) => t.id === (chosen ?? opening)) ?? tabs[0];

  return (
    <>
      {failed && <Failed onRetry={reload} />}
      <FeedTabs tabs={tabs.map((t) => ({ id: t.id, label: t.label, count: t.posts.length }))} selected={tab.id} onSelect={setChosen} />
      <div role="tabpanel" aria-label={tab.label} className="space-y-3">
        {tab.posts.length === 0 && <Empty filter={filter} onPost={onPost} />}
        {tab.posts.map((post) => (
          <PostCard
            key={post.id} post={post} uid={uid} blocked={data.blocked}
            dog={data.dogs.find((d) => d.uid === post.authorUid)}
            // A changed post arrives through onPostChanged.
            onChanged={(updated) => { if (!updated) { reload(); onReload(); } }}
          />
        ))}
      </div>
    </>
  );
}

function Paged({ filter, uid, city, onPost, onReload }: Props) {
  const all = filter === 'all';
  // Pins are read by type, so an older warning isn't lost behind the first page.
  const safety = useTypePosts(uid, city, all ? PINNED_TEMPLATES : NO_TYPES);
  const ready = !all || !!safety.data || safety.failed;
  const { list, failed, reload, loadingMore, moreFailed, loadMore, end } = usePostPages({
    template: filter,
    uid,
    loadCity: async () => city,
    // Answers and replies arrive while the tab is in the background.
    reloadOnReturn: true,
    // The end of the list is only on screen once the pins are in.
    paused: !ready,
  });
  const blocked = list?.blocked ?? new Set<string>();
  const feed = list && ready ? allFeed(list.posts, safety.data?.posts ?? [], blocked, Date.now()) : null;
  const count = feed ? feed.pinned.length + feed.rest.length : 0;
  const dogs = [...(safety.data?.dogs ?? []), ...(list?.dogs ?? [])];

  function card(post: CityPost): ReactNode {
    return (
      <PostCard
        key={post.id} post={post} uid={uid} blocked={blocked} compact={all}
        dog={dogs.find((d) => d.uid === post.authorUid)}
        // A changed post arrives through onPostChanged.
        onChanged={(updated) => { if (!updated) { reload(); safety.reload(); onReload(); } }}
      />
    );
  }

  return (
    <>
      {(failed || safety.failed) && <Failed onRetry={() => { reload(); safety.reload(); }} />}
      {/* A page of closed posts leaves nothing to show while the next one loads. */}
      {((!feed && !failed) || (!!feed && count === 0 && !!list?.cursor && !moreFailed)) && <Spinner />}
      {feed?.pinned.map((post) => (
        <div key={post.id} className="space-y-1.5 rounded-[18px] border-[3px] border-amber-spine bg-gold-light p-1.5">
          <p className="flex items-center gap-1.5 px-1.5 text-[13px] font-black text-brown">
            <Icon name="pin" size={16} />
            Pinned
          </p>
          {card(post)}
        </div>
      ))}
      {feed?.rest.map(card)}
      {feed && count === 0 && !list?.cursor && <Empty filter={filter} onPost={onPost} />}
      {feed && !!list?.cursor && <MorePosts end={end} loading={loadingMore} failed={moreFailed} onMore={() => void loadMore()} />}
    </>
  );
}
