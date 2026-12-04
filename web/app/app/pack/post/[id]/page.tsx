'use client';
// web/app/app/pack/post/[id]/page.tsx
// One city post on its own page, with who answered and the replies. Opened from
// the Neighbarkhood lists and from a notification. Mirrors mobile/app/pack/post/[id].tsx.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import PostCard from '../../../../../components/neighbarkhood/PostCard';
import Replies from '../../../../../components/neighbarkhood/Replies';
import SignInGate from '../../../../../components/SignInGate';
import { Icon } from '../../../../../components/icons';
import { getFirebase } from '../../../../../shared/utils/firebase';
import { getUserDogProfile, isProfileComplete, onAuthStateChanged } from '../../../../../lib/auth';
import type { User } from '../../../../../lib/auth';
import { loadPost } from '../../../../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../../../../lib/packDayAttendees';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../../../../lib/blocks';
import { asPastView, canSeePost, isOpenPost, isNeighbarkhoodPost, POST_TEMPLATES } from '../../../../../../shared/cityFeed';
import type { CityPost } from '../../../../../../shared/cityFeed';

interface Loaded { post: CityPost; dog?: Attendee; blocked: Set<string>; canReply: boolean }

function Spinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-24">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={36} /></span>
    </div>
  );
}

export default function CityPostPage({ params }: { params: { id: string } }) {
  const postId = params.id;
  const router = useRouter();
  // undefined until auth answers.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const uid = user?.uid;
  // undefined while loading, null when the post is gone.
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const latest = useRef(0);

  // Replaces a running load, which may predate a save or a new block.
  const reload = useCallback(() => {
    latest.current += 1;
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  // A block, or its Undo, changes what may be shown. Clearing first means a
  // failed reload can't leave blocked content up.
  useEffect(() => {
    const onBlocks = () => {
      setData(undefined);
      reload();
    };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, [reload]);

  // Another post or member: nothing on screen carries over.
  useEffect(() => setData(undefined), [uid, postId]);

  // A failed reload keeps what's already on screen.
  useEffect(() => {
    if (!uid) return undefined;
    const run = ++latest.current;
    setFailed(false);
    (async () => {
      try {
        const [blocked, post, profile] = await Promise.all([getBlockedUserIds(uid), loadPost(postId), getUserDogProfile(uid)]);
        // Old recommendation requests, from a link or a notification, now live in Sniff Spots.
        if (post && !isNeighbarkhoodPost(post)) {
          if (run === latest.current) router.replace('/app/pack?view=spots');
          return;
        }
        // loadPost filters neither expiry nor blocks.
        const shown = post && POST_TEMPLATES[post.template] && canSeePost(post, uid, Date.now()) && !blocked.has(post.authorUid);
        const dog = shown ? (await loadDogCards([post.authorUid]))[0] : undefined;
        if (run !== latest.current) return;
        setData(shown ? { post, dog, blocked, canReply: isProfileComplete(profile) } : null);
      } catch (error) {
        console.warn('Failed to load post:', error);
        if (run === latest.current) setFailed(true);
      }
    })();
    return () => { latest.current += 1; };
  }, [uid, postId, version, router]);

  if (user === undefined) return <Spinner />;
  if (!user) return <SignInGate title="Sign in to see this post" />;

  let body;
  if (data === null) {
    body = (
      <Gate heading="That post is gone.">
        <Link href="/app/pack?view=feed" className="btn-secondary inline-flex min-h-[44px] items-center">Back to your neighbors</Link>
      </Gate>
    );
  } else if (data) {
    body = (
      <div className="space-y-3 px-4 pb-10">
        <PostCard
          key={data.post.id} post={isOpenPost(data.post, Date.now()) ? data.post : asPastView(data.post)} dog={data.dog} blocked={data.blocked} uid={user.uid} showWho
          onChanged={(updated) => {
            setData((d) => (updated ? d && { ...d, post: updated } : null));
            reload();
          }}
        />
        <Replies
          key={`replies-${data.post.id}`} post={data.post} blocked={data.blocked} uid={user.uid} canReply={data.canReply}
          onChanged={(updated) => {
            if (updated !== undefined) setData((d) => updated && d && { ...d, post: updated });
            reload(); // the post may have ended, or a replier may now be blocked
          }}
        />
      </div>
    );
  } else if (failed) {
    body = (
      <Gate heading="We couldn’t load this post">
        <button type="button" className="btn-secondary min-h-[44px]" onClick={reload}>Try again</button>
      </Gate>
    );
  } else {
    body = <Spinner />;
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
        <h1 className="font-display text-[26px] leading-none text-brown">{(data && POST_TEMPLATES[data.post.template].label) || 'Post'}</h1>
      </header>
      {body}
    </div>
  );
}

function Gate({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 px-8 py-16 text-center text-brown">
      <Icon name="paw" size={40} />
      <h2 className="font-display text-3xl">{heading}</h2>
      {children}
    </div>
  );
}
