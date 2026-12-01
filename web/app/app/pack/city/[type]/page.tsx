'use client';
// web/app/app/pack/city/[type]/page.tsx
// One Neighbarkhood category (or all of them) as yours and neighbors' posts, with
// that type's post form. Sniff Spots lists the city's places above its requests.
// /app/pack/city/{PostTemplate | 'all'}. Mirrors mobile/app/pack/city/[type].tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import PostCard from '../../../../../components/neighbarkhood/PostCard';
import Composer from '../../../../../components/neighbarkhood/Composer';
import SniffSpots from '../../../../../components/neighbarkhood/SniffSpots';
import MorePosts from '../../../../../components/neighbarkhood/MorePosts';
import PostGroups from '../../../../../components/neighbarkhood/PostGroups';
import { usePostPages } from '../../../../../components/neighbarkhood/usePostPages';
import LostAlertCard from '../../../../../components/LostAlertCard';
import SignInGate from '../../../../../components/SignInGate';
import { Icon } from '../../../../../components/icons';
import { getFirebase } from '../../../../../shared/utils/firebase';
import { getUserDogProfile, isProfileComplete, onAuthStateChanged } from '../../../../../lib/auth';
import type { User } from '../../../../../lib/auth';
import { loadLostAlerts, markCategorySeen, type CityLostAlert } from '../../../../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../../../../lib/blocks';
import { POST_TEMPLATE_KEYS, POST_TEMPLATES, SITTER_SWAP_LABELS, sortForList, walkGroup } from '../../../../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../../../../shared/cityFeed';
import { FEED_OPEN_AT_FIRST, feedPages } from '../../../../../../shared/cityFeedGroups';

interface Member { city: string | undefined; state: string | undefined; canPost: boolean; dogName: string }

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
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [composing, setComposing] = useState(false);
  const [open, setOpen] = useState(FEED_OPEN_AT_FIRST);
  // Sniff Spots keeps its single list; every other screen splits yours from neighbors'.
  const spots = template === 'recommend';
  const { list, failed, version, reload, loadingMore, moreFailed, loadMore, end } = usePostPages({
    template: template ?? 'all',
    uid,
    paused: composing || (!spots && !feedPages(open)),
    excludeOwn: !spots,
    loadCity: async () => {
      const profile = await getUserDogProfile(uid!);
      const city = profile?.city?.trim() || undefined;
      const state = profile?.state?.trim() || undefined;
      setMember({ city, state, canPost: isProfileComplete(profile), dogName: profile?.name?.trim() || 'Your dog' });
      return city;
    },
  });

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  // All shows every category at once, so it clears none of their badges.
  useEffect(() => { if (template) markCategorySeen(template); }, [template]);

  // A block, or its Undo, changes what may be shown. The post list clears itself.
  useEffect(() => {
    const onBlocks = () => setLost([]);
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  // Open alerts head the Found a Pup list.
  const city = member?.city;
  useEffect(() => {
    if (!uid || !city || template !== 'found_dog') return undefined;
    let active = true;
    getBlockedUserIds(uid)
      .then((blocked) => loadLostAlerts(city, blocked))
      .then((alerts) => { if (active) setLost(alerts.filter((a) => a.data.status !== 'found')); })
      .catch((error) => console.warn('Failed to load lost alerts:', error));
    return () => { active = false; };
  }, [uid, city, template, version]);

  if (user === undefined) return <Spinner />;
  if (!user) return <SignInGate title="Sign in to see your neighbors" />;

  const group = template && GROUPS[template];
  const now = Date.now();
  // Sniff Spots' open requests; blocked authors are left out.
  const asks = spots && list ? sortForList('recommend', list.posts.filter((p) => !list.blocked.has(p.authorUid)), now) : [];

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
            <SniffSpots
              uid={user.uid} city={member.city} state={member.state} reloadToken={version}
              onAsk={() => setComposing(true)} askingCount={asks.length}
              asking={list && asks.map((post) => (
                <PostCard
                  key={post.id} post={post} uid={user.uid} blocked={list.blocked}
                  dog={list.dogs.find((d) => d.uid === post.authorUid)}
                  // A changed post arrives through onPostChanged.
                  onChanged={(updated) => { if (!updated) reload(); }}
                />
              ))}
            />
          )}
          {!spots && member?.city && (
            <PostGroups
              uid={user.uid} city={member.city} template={template} grouping={group}
              list={list} failed={failed} version={version} reload={reload}
              open={open} setOpen={setOpen}
              postButton={!member.canPost
                ? <p className="text-[15px] font-extrabold text-brown-mid">Finish your dog’s profile to post to your neighbors.</p>
                : <button type="button" className="chip min-h-[44px] px-4" onClick={() => setComposing(true)}>{template ? 'Post here' : 'Bark to your neighbors'}</button>}
              more={feedPages(open) && !!list?.cursor && <MorePosts end={end} loading={loadingMore} failed={moreFailed} onMore={() => void loadMore()} />}
            />
          )}
          {spots && (
            <>
          {failed && (
            <div className="card space-y-2 p-4">
              <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load these posts. Check your connection and try again.</p>
              <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
            </div>
          )}
          {!list && !failed && <Spinner />}
          {!!list?.cursor && <MorePosts end={end} loading={loadingMore} failed={moreFailed} onMore={() => void loadMore()} />}
            </>
          )}
          {!member && !failed && !spots && <Spinner />}
          {!member && failed && !spots && (
            <div className="card space-y-2 p-4">
              <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load these posts. Check your connection and try again.</p>
              <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
            </div>
          )}
        </div>
        {template && !spots && member && (
          <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 px-4 py-2 lg:bottom-0">
            {member.canPost ? (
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
