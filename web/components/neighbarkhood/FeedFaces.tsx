'use client';
// web/components/neighbarkhood/FeedFaces.tsx
// Other members' dogs on a feed card: the photo stack of who's in on a walk, and
// the newest reply. Mirrors mobile/components/neighbarkhood/FeedFaces.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { loadNewestReply } from '../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import type { CityPost, CityReply } from '../../../shared/cityFeed';
import { seeAllText, whosInStack, type FaceDog } from '../../../shared/feedFaces';
import { Icon } from '../icons';
import { Avatar, MESSAGE } from './CardParts';
import { ago } from './PostCard';

const FACE = 'h-[22px] w-[22px] flex-none rounded-full border-2 border-white';

export function WhosIn({ count, dogs }: { count: number; dogs: FaceDog[] }) {
  const stack = whosInStack(count, dogs);
  if (!stack) return null;
  return (
    <div className="flex items-center gap-2">
      {stack.faces.length > 0 && (
        // The line beside it names them.
        <span aria-hidden="true" className="flex flex-none items-center">
          <span className="flex -space-x-1.5">
            {stack.faces.map((d) => (d.photo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img key={d.uid} src={d.photo} alt="" className={`${FACE} object-cover`} />
              : <span key={d.uid} className={`${FACE} flex items-center justify-center bg-cream-dark text-brown`}><Icon name="paw" size={12} /></span>))}
          </span>
          {stack.more > 0 && <span className="ml-1 text-[12px] font-black text-brown">+{stack.more}</span>}
        </span>
      )}
      <p className="min-w-0 break-words text-[14px] font-black text-brown">{stack.line}</p>
    </div>
  );
}

/** The newest reply under a card's icon row, and "See all N". One read, plus the replier's photo. */
export function ReplyPreview({ post, blocked }: { post: CityPost; blocked: ReadonlySet<string> }) {
  const [reply, setReply] = useState<CityReply | null>(null);
  const [dog, setDog] = useState<Attendee | null>(null);
  const { id, past, replyCount } = post;

  useEffect(() => {
    let active = true;
    loadNewestReply(id, blocked, past)
      .then(async (next) => {
        if (!active) return;
        setReply(next);
        if (!next) return;
        const [card] = await loadDogCards([next.uid]);
        if (active) setDog(card ?? null);
      })
      // Only a preview: the post's page has the replies and says when they fail.
      .catch((e) => console.warn('Failed to load the newest reply:', e));
    return () => { active = false; };
  }, [id, past, replyCount, blocked]);

  if (!reply || blocked.has(reply.uid)) return null;
  const card = dog?.uid === reply.uid ? dog : null;
  const name = card?.name ?? reply.dogName;
  const all = seeAllText(replyCount, blocked.size > 0);
  const href = `/app/pack/post/${id}`;
  return (
    <div className="border-t border-brown/20 pt-2">
      <Link href={href} className="flex min-h-[44px] gap-2">
        <Avatar src={card?.photo} name={name} size={28} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="break-words text-[14px] font-black text-brown">{name}</span>
            <span className="text-[12px] font-semibold text-brown-mid">{ago(reply.createdAtMs)}</span>
          </span>
          <span className={`line-clamp-2 ${MESSAGE}`}>{reply.text}</span>
        </span>
      </Link>
      {all && <Link href={href} className="inline-flex min-h-[44px] items-center text-[13px] font-black text-brown-mid">{all}</Link>}
    </div>
  );
}
