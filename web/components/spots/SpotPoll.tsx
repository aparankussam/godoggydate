'use client';
// web/components/spots/SpotPoll.tsx
// One place in a Sniff Spots list: its rank (the number on its pin), score, bar,
// counts, top howl and your vote. The place page reuses the bar and the button.
// Mirrors mobile/components/spots/SpotPoll.tsx.

import { useState } from 'react';
import Link from 'next/link';
import { Icon } from '../icons';
import VoteSheet from './VoteSheet';
import { useMyVote, useTopHowl } from './hooks';
import type { PlaceInfo } from '../../lib/spots';
import type { Spot } from '../../../shared/spots';
import { countsLine, scoreLabel } from '../../../shared/spotCards';
import { PLACE_CATEGORIES } from '../../../shared/places';

/** Green for wags over red for growls; the counts beside it say the numbers. */
export function ScoreBar({ spot }: { spot: Spot }) {
  const total = spot.wags + spot.growls;
  return (
    <span aria-hidden="true" className={`block h-1.5 overflow-hidden rounded-full ${total ? 'bg-rose' : 'bg-cream-dark'}`}>
      <span className="block h-full bg-[#4C9F70]" style={{ width: `${total ? (spot.wags / total) * 100 : 0}%` }} />
    </span>
  );
}

export function VoteButton({ uid, spot, name }: { uid: string; spot: Spot; name: string }) {
  const mine = useMyVote(uid, spot.id);
  const [voting, setVoting] = useState(false);
  if (mine === undefined) return null;
  const text = mine ? `You ${mine.vote === 'wag' ? 'wagged' : 'growled'}. Edit` : 'Wag or Growl';
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${text}, ${name}`} onClick={() => setVoting(true)} className="chip min-h-[44px] w-full justify-center px-4">{text}</button>
      {voting && <VoteSheet uid={uid} spotId={spot.id} onClose={() => setVoting(false)} />}
    </>
  );
}

export default function SpotCard({ uid, spot, info, rank, showType, blocked }: {
  uid: string; spot: Spot; info: PlaceInfo | null; rank?: number; showType?: boolean;
  /** Null until read. */
  blocked: Set<string> | null;
}) {
  const howl = useTopHowl(spot, blocked);
  const name = info?.name ?? 'Listing unavailable';
  return (
    <li className="card space-y-2 p-3">
      <Link href={`/app/places/${spot.id}`} className="block space-y-2 text-brown">
        <span className="flex items-start gap-2.5">
          {rank !== undefined && (
            <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brown text-[14px] font-black text-cream">
              <span className="sr-only">Number </span>{rank}
            </span>
          )}
          <span className="min-w-0 flex-1">
            {showType && <span className="block text-[12px] font-black uppercase tracking-wide text-brown-mid">{PLACE_CATEGORIES[spot.category]?.label}</span>}
            <span className="block break-words text-[16px] font-black">{name}</span>
            {!!spot.businessId && <span className="my-0.5 inline-block rounded-full border-2 border-brown bg-gold-light px-2 text-[12px] font-black">Bookable</span>}
            <span className="block break-words text-[13px] font-semibold text-brown-mid">{info ? info.address : 'Apple Maps has no details for this one right now.'}</span>
          </span>
          <span className="flex-none text-[17px] font-black">{scoreLabel(spot)}</span>
        </span>
        <ScoreBar spot={spot} />
        <span className="block text-[13px] font-semibold text-brown-mid">{countsLine(spot, !blocked || blocked.size > 0)}</span>
        {howl && (
          <span className="block border-l-2 border-primary pl-2.5">
            <span className="line-clamp-3 break-words text-[15px] font-normal leading-[1.45]">“{howl.howl}”</span>
            <span className="flex items-center gap-1 text-[12px] font-semibold text-brown-mid">
              <span className="min-w-0 break-words">{howl.dogName}</span>
              {howl.upvotes > 0 && (
                <>
                  <span aria-hidden="true" className="flex items-center gap-1">· <Icon name="bone" size={14} />{howl.upvotes}</span>
                  <span className="sr-only">, {howl.upvotes} {howl.upvotes === 1 ? 'bone' : 'bones'}</span>
                </>
              )}
            </span>
          </span>
        )}
      </Link>
      <VoteButton uid={uid} spot={spot} name={name} />
    </li>
  );
}
