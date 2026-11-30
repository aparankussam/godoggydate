'use client';
// web/app/app/pack/post/[id]/page.tsx
// One city post on its own page, with the list of who answered. Opened from the
// Neighbarkhood lists and from a notification. Mirrors mobile/app/pack/post/[id].tsx.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import PostCard from '../../../../../components/neighbarkhood/PostCard';
import SignInGate from '../../../../../components/SignInGate';
import { Icon } from '../../../../../components/icons';
import { getFirebase } from '../../../../../shared/utils/firebase';
import { onAuthStateChanged } from '../../../../../lib/auth';
import type { User } from '../../../../../lib/auth';
import { loadPost } from '../../../../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../../../../lib/packDayAttendees';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../../../../lib/blocks';
import { isPostLive, POST_TEMPLATES } from '../../../../../../shared/cityFeed';
import type { CityPost } from '../../../../../../shared/cityFeed';

interface Loaded { post: CityPost; dog?: Attendee; blocked: Set<string> }

function Spinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-24">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={36} /></span>
    </div>
  );
}

export default function CityPostPage({ params }: { params: { id: string } }) {
  const postId = params.id;
  // undefined until auth answers.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const uid = user?.uid;
  // undefined while loading, null when the post is gone.
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const loading = useRef(false);

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  // A block, or its Undo, changes what may be shown.
  useEffect(() => {
    const reload = () => setVersion((v) => v + 1);
    window.addEventListener(BLOCKS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, reload);
  }, []);

  useEffect(() => {
    if (!uid) return undefined;
    let active = true;
    loading.current = true;
    // Clear first: a failed reload must not leave the old post up.
    setData(undefined);
    setFailed(false);
    (async () => {
      try {
        const [blocked, post] = await Promise.all([getBlockedUserIds(uid), loadPost(postId)]);
        // loadPost filters neither expiry nor blocks.
        const shown = post && POST_TEMPLATES[post.template] && isPostLive(post, Date.now()) && !blocked.has(post.authorUid);
        const dog = shown ? (await loadDogCards([post.authorUid]))[0] : undefined;
        if (!active) return;
        loading.current = false;
        setData(shown ? { post, dog, blocked } : null);
      } catch (error) {
        console.warn('Failed to load post:', error);
        if (!active) return;
        loading.current = false;
        setFailed(true);
      }
    })();
    return () => { active = false; };
  }, [uid, postId, version]);

  if (user === undefined) return <Spinner />;
  if (!user) return <SignInGate title="Sign in to see this post" />;

  const reload = () => setVersion((v) => v + 1);

  let body;
  if (failed) {
    body = (
      <Gate heading="We couldn’t load this post">
        <button type="button" className="btn-secondary min-h-[44px]" onClick={reload}>Try again</button>
      </Gate>
    );
  } else if (data === null) {
    body = (
      <Gate heading="That post is gone.">
        <Link href="/app/pack?view=feed" className="btn-secondary inline-flex min-h-[44px] items-center">Back to your neighbors</Link>
      </Gate>
    );
  } else if (data) {
    body = (
      <div className="px-4 pb-10">
        <PostCard
          key={data.post.id} post={data.post} dog={data.dog} blocked={data.blocked} uid={user.uid} showWho
          onChanged={(updated) => {
            // A load already running may have read from before this change: start it again.
            if (!updated || loading.current) reload();
            else setData((d) => d && { ...d, post: updated });
          }}
        />
      </div>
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
