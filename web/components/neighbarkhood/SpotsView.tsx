'use client';
// web/components/neighbarkhood/SpotsView.tsx
// The signed-in Sniff Spots view of the Pack tab: the city's places, neighbors'
// requests and "Ask neighbors". Mirrors mobile/components/neighbarkhood/SpotsView.tsx.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import PostCard from './PostCard';
import Composer from './Composer';
import SniffSpots from './SniffSpots';
import MorePosts from './MorePosts';
import OwnPostsLine from './OwnPostsLine';
import { usePostPages } from './usePostPages';
import { Icon } from '../icons';
import { sortForList } from '../../../shared/cityFeed';

interface Props { uid: string; city: string | undefined; state: string | undefined }

export default function SpotsView({ city, ...rest }: Props) {
  if (!city) {
    return (
      <div className="card space-y-3 p-4">
        <p className="text-[15px] font-extrabold text-brown-mid">Add your city to your dog’s profile to see what’s happening nearby.</p>
        <Link href="/app/profile" className="btn-secondary inline-flex min-h-[44px] items-center">Go to my dog’s profile</Link>
      </div>
    );
  }
  return <Spots key={city} city={city} {...rest} />;
}

function Spots({ uid, city, state }: Props & { city: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const { list, failed, version, reload, loadingMore, moreFailed, loadMore, end } = usePostPages({
    template: 'recommend', uid, paused: asking, excludeOwn: true, loadCity: async () => city,
  });

  if (asking) {
    return <Composer uid={uid} city={city} template="recommend" onCancel={() => setAsking(false)} onPosted={() => router.push('/app/pack?view=feed&filter=mine')} />;
  }

  // Open requests; yours are in My Barks, blocked authors left out.
  const asks = list
    ? sortForList('recommend', list.posts.filter((p) => !list.blocked.has(p.authorUid) && p.authorUid !== uid), Date.now()) : [];

  return (
    <div className="space-y-3">
      <OwnPostsLine uid={uid} template="recommend" version={version} />
      <SniffSpots
        uid={uid} city={city} state={state} reloadToken={version}
        onAsk={() => setAsking(true)}
        asking={list ? asks.map((post) => (
          <PostCard
            key={post.id} post={post} uid={uid} blocked={list.blocked}
            dog={list.dogs.find((d) => d.uid === post.authorUid)}
            // A changed post arrives through onPostChanged.
            onChanged={(updated) => { if (!updated) reload(); }}
          />
        )) : []}
      />
      {failed && (
        <div className="card space-y-2 p-4">
          <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load these posts. Check your connection and try again.</p>
          <button type="button" className="chip min-h-[44px] px-4" onClick={reload}>Try again</button>
        </div>
      )}
      {!list && !failed && (
        <div className="flex items-center justify-center py-8">
          <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={32} /></span>
        </div>
      )}
      {!!list?.cursor && <MorePosts end={end} loading={loadingMore} failed={moreFailed} onMore={() => void loadMore()} />}
    </div>
  );
}
