'use client';
// web/app/app/pack/city/[type]/page.tsx
// One Neighbarkhood category (or all of them) as a paged list, with that type's
// post form. Sniff Spots lists the city's places above its requests.
// /app/pack/city/{PostTemplate | 'all'}. Mirrors mobile/app/pack/city/[type].tsx.

import { Fragment, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import PostCard from '../../../../../components/neighbarkhood/PostCard';
import Composer from '../../../../../components/neighbarkhood/Composer';
import SniffSpots from '../../../../../components/neighbarkhood/SniffSpots';
import LostAlertCard from '../../../../../components/LostAlertCard';
import SignInGate from '../../../../../components/SignInGate';
import { Icon } from '../../../../../components/icons';
import { getFirebase } from '../../../../../shared/utils/firebase';
import { getUserDogProfile, isProfileComplete, onAuthStateChanged } from '../../../../../lib/auth';
import type { User } from '../../../../../lib/auth';
import {
  loadLostAlerts, loadPostsPage, markCategorySeen, onPostChanged, trackPostChanges, type CityLostAlert,
} from '../../../../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../../../../lib/packDayAttendees';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../../../../lib/blocks';
import {
  applyPostChanges, POST_TEMPLATE_KEYS, POST_TEMPLATES, SITTER_SWAP_LABELS, sortForList, walkGroup,
} from '../../../../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../../../../shared/cityFeed';

interface Member { city: string | undefined; state: string | undefined; canPost: boolean; dogName: string }
interface List { posts: CityPost[]; cursor: unknown | null; blocked: Set<string>; dogs: Attendee[] }

/** The categories that list under headings, with their order. */
const GROUPS: Partial<Record<PostTemplate, { order: string[]; of: (post: CityPost, nowMs: number) => string }>> = {
  walk_buddy: { order: ['Today', 'Tomorrow', 'This week'], of: walkGroup },
  sitter_swap: {
    order: [SITTER_SWAP_LABELS.need, SITTER_SWAP_LABELS.offer],
    // Posts from before the choice existed list as needing a sitter.
    of: (post) => SITTER_SWAP_LABELS[post.swap === 'offer' ? 'offer' : 'need'],
  },
};

const BACK = '/app/pack?view=feed';
const BACK_BUTTON = 'flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream text-brown shadow-[0_3px_0_rgba(42,31,74,0.28)]';

export default function CityCategoryPage({ params }: { params: { type: string } }) {
  const template = POST_TEMPLATE_KEYS.find((k) => k === params.type);
  // The type arrives from links, so anything unknown goes to the front screen.
  if (!template && params.type !== 'all') redirect(BACK);
  return <CategoryList key={params.type} template={template} />;
}

function Spinner() {
  return (
    <div className="flex items-center justify-center py-24">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={36} /></span>
    </div>
  );
}

function CategoryList({ template }: { template?: PostTemplate }) {
  // undefined until auth answers.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const uid = user?.uid;
  const [member, setMember] = useState<Member | null>(null);
  const [list, setList] = useState<List | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [failed, setFailed] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [composing, setComposing] = useState(false);
  const [version, setVersion] = useState(0);
  const latest = useRef(0); // a reload makes older reads stale
  const busy = useRef(false); // no next page while any read is running
  const end = useRef<HTMLDivElement>(null);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  useEffect(() => {
    (template ? [template] : POST_TEMPLATE_KEYS).forEach(markCategorySeen);
  }, [template]);

  // A block, or its Undo, changes what may be shown. Clearing also remounts the
  // cards, so an unblocked post comes back.
  useEffect(() => {
    const onBlocks = () => {
      setList(null);
      setLost([]);
      setVersion((v) => v + 1);
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  // A card changed or lost its post.
  useEffect(() => onPostChanged((id, post) => {
    setList((l) => l && { ...l, posts: applyPostChanges(l.posts, new Map([[id, post]])) });
  }), []);

  useEffect(() => {
    if (!uid) return undefined;
    const run = ++latest.current;
    busy.current = true;
    setFailed(false);
    setMoreFailed(false);
    setLoadingMore(false);
    const saved = trackPostChanges();
    (async () => {
      try {
        const profile = await getUserDogProfile(uid);
        const city = profile?.city?.trim() || undefined;
        if (run !== latest.current) return;
        const state = profile?.state?.trim() || undefined;
        setMember({ city, state, canPost: isProfileComplete(profile), dogName: profile?.name?.trim() || 'Your dog' });
        if (!city) return;
        const blocked = await getBlockedUserIds(uid);
        if (template === 'found_dog') {
          void loadLostAlerts(city, blocked).then((alerts) => {
            if (run === latest.current) setLost(alerts.filter((a) => a.data.status !== 'found'));
          });
        }
        const page = await loadPostsPage({ city, template, blocked });
        const dogs = await loadDogCards(Array.from(new Set(page.posts.map((p) => p.authorUid))));
        if (run === latest.current) setList({ ...page, posts: saved.apply(page.posts), blocked, dogs });
      } catch (error) {
        console.warn('Failed to load posts:', error);
        if (run !== latest.current) return;
        // The old list may hold someone blocked since it was read.
        setList(null);
        setFailed(true);
      } finally {
        saved.stop();
        if (run === latest.current) busy.current = false;
      }
    })();
    return () => { latest.current += 1; };
  }, [uid, template, version]);

  async function loadMore() {
    const city = member?.city;
    if (!city || !list?.cursor || busy.current) return;
    const run = latest.current;
    busy.current = true;
    setLoadingMore(true);
    setMoreFailed(false);
    const saved = trackPostChanges();
    try {
      const page = await loadPostsPage({ city, template, blocked: list.blocked, cursor: list.cursor });
      const known = new Set(list.dogs.map((d) => d.uid));
      const dogs = await loadDogCards(Array.from(new Set(page.posts.map((p) => p.authorUid))).filter((id) => !known.has(id)));
      if (run === latest.current) {
        const posts = saved.apply(page.posts);
        setList((l) => l && { ...l, posts: [...l.posts, ...posts], cursor: page.cursor, dogs: [...l.dogs, ...dogs] });
      }
    } catch (error) {
      console.warn('Failed to load more posts:', error);
      if (run === latest.current) setMoreFailed(true);
    } finally {
      saved.stop();
      if (run === latest.current) {
        busy.current = false;
        setLoadingMore(false);
      }
    }
  }

  // Next page as the end comes into view; the button stays for retry.
  useEffect(() => {
    if (!end.current || moreFailed) return undefined;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) void loadMore(); }, { rootMargin: '200px' });
    observer.observe(end.current);
    return () => observer.disconnect();
    // loadMore reads `list`, so a new list needs a new observer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, moreFailed, composing]);

  if (user === undefined) return <Spinner />;
  if (!user) return <SignInGate title="Sign in to see your neighbors" />;

  const spots = template === 'recommend';
  const group = template && GROUPS[template];
  const now = Date.now();
  // Blocked authors are left out here too, so no heading stands over nothing.
  const posts = list ? sortForList(template ?? 'all', list.posts.filter((p) => !list.blocked.has(p.authorUid)), now) : [];
  // A stable sort: the list's order holds inside each group.
  if (group) posts.sort((a, b) => group.order.indexOf(group.of(a, now)) - group.order.indexOf(group.of(b, now)));

  let body;
  if (member && !member.city) {
    body = (
      <div className="flex flex-col items-center gap-4 px-8 py-16 text-center text-brown">
        <Icon name="paw" size={40} />
        <h2 className="font-display text-2xl">Add your city to your dog’s profile to see what’s happening nearby.</h2>
        <Link href="/app/profile" className="btn-secondary inline-flex min-h-[44px] items-center">Go to my dog’s profile</Link>
      </div>
    );
  } else if (composing && member?.city) {
    body = (
      <div className="px-4 pb-10">
        <Composer
          uid={user.uid} city={member.city} dogName={member.dogName} template={template}
          onCancel={() => setComposing(false)}
          onPosted={() => { setComposing(false); reload(); }}
        />
      </div>
    );
  } else {
    body = (
      <>
        <div className="flex-1 space-y-3 px-4 pb-6">
          {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={user.uid} />)}
          {spots && member?.city && (
            <SniffSpots uid={user.uid} city={member.city} state={member.state} reloadToken={version} />
          )}
          {failed && (
            <div className="card space-y-2 p-4">
              <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load these posts. Check your connection and try again.</p>
              <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
            </div>
          )}
          {!list && !failed && <Spinner />}
          {/* shortcut: sorted across loaded pages only; fine while a category holds a few dozen live posts */}
          {list && posts.map((post, index) => {
            const heading = group?.of(post, now);
            return (
              <Fragment key={post.id}>
                {!!heading && (index === 0 || group?.of(posts[index - 1], now) !== heading) && (
                  <h2 className="font-display text-[22px] leading-none text-brown">{heading}</h2>
                )}
                <PostCard
                  post={post} uid={user.uid} blocked={list.blocked}
                  dog={list.dogs.find((d) => d.uid === post.authorUid)}
                  // A changed post arrives through onPostChanged.
                  onChanged={(updated) => { if (!updated) reload(); }}
                />
              </Fragment>
            );
          })}
          {list && posts.length === 0 && (
            <div className="card space-y-2 p-4">
              <p className="text-[15px] font-extrabold text-brown-mid">{spots ? 'Nobody’s asking right now.' : 'Nothing here right now.'}</p>
              <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Check again</button>
            </div>
          )}
          {!!list?.cursor && (
            <div ref={end} className="flex flex-wrap items-center gap-2">
              {moreFailed && <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load more posts.</p>}
              <button type="button" className="chip min-h-[44px] px-4 disabled:opacity-50" disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore ? 'Loading…' : moreFailed ? 'Try again' : 'Show more'}
              </button>
            </div>
          )}
        </div>
        {template && member && (
          <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 px-4 py-2 lg:bottom-0">
            {/* Asking for a spot has a lighter gate than posting; the server explains a refusal. */}
            {spots ? (
              <button type="button" onClick={() => setComposing(true)} className="btn-primary min-h-[52px] w-full">
                Ask neighbors for a spot
              </button>
            ) : member.canPost ? (
              <button
                type="button"
                aria-label={`Post here, in ${POST_TEMPLATES[template].label}`}
                onClick={() => setComposing(true)}
                className="btn-primary min-h-[52px] w-full"
              >
                Post here
              </button>
            ) : (
              <p className="card px-4 py-2 text-[15px] font-extrabold text-brown-mid">Finish your dog’s profile to post to your neighbors.</p>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col">
      <header className="flex h-14 flex-none items-center gap-2 px-4">
        {composing ? (
          <button type="button" aria-label="Back to the list" className={BACK_BUTTON} onClick={() => setComposing(false)}>
            <Icon name="chevron-left" size={24} />
          </button>
        ) : (
          <Link href={BACK} aria-label="Back to your neighbors" className={BACK_BUTTON}>
            <Icon name="chevron-left" size={24} />
          </Link>
        )}
        <h1 className="font-display text-[26px] leading-none text-brown">{template ? POST_TEMPLATES[template].label : 'All posts'}</h1>
      </header>
      {body}
    </div>
  );
}
