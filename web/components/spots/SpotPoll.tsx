'use client';
// web/components/spots/SpotPoll.tsx
// One business in a poll: its wags and growls as two bars, your vote, and in a
// list the link to its howls.
// Mirrors mobile/components/spots/SpotPoll.tsx.

import { useState } from 'react';
import Link from 'next/link';
import VoteSheet, { VOTE_OPTIONS } from './VoteSheet';
import { useMyVote } from './hooks';
import type { PlaceInfo } from '../../lib/spots';
import { howlLine, type Spot, type Vote } from '../../../shared/spots';
import { PLACE_CATEGORIES } from '../../../shared/places';

function Bar({ one, many, count, max, color }: { one: string; many: string; count: number; max: number; color: string }) {
  return (
    <div className="flex items-center gap-2 text-[13px] font-black text-brown">
      <span aria-hidden="true" className="w-14 flex-none">{many}</span>
      <span aria-hidden="true" className="h-4 flex-1 overflow-hidden rounded-full border-2 border-brown bg-cream">
        <span className={`block h-full ${color} transition-[width] motion-reduce:transition-none`} style={{ width: `${max ? (count / max) * 100 : 0}%` }} />
      </span>
      <span aria-hidden="true" className="w-8 flex-none text-right">{count}</span>
      <span className="sr-only">{count} {count === 1 ? one : many}</span>
    </div>
  );
}

/** `max`: the poll's largest count, which a full bar stands for. */
export default function SpotRow({ uid, spot, info, max, showType, hasBlocks, linked = true }: {
  uid: string; spot: Spot; info: PlaceInfo | null; max: number; showType?: boolean; hasBlocks?: boolean; linked?: boolean;
}) {
  const mine = useMyVote(uid, spot.id);
  const [voting, setVoting] = useState<{ vote?: Vote } | null>(null);
  const name = info?.name ?? 'Listing unavailable';
  const howls = howlLine(spot, hasBlocks);
  const heading = (
    <>
      <span className="block break-words text-[16px] font-black text-brown">{name}</span>
      <span className="block break-words text-[13px] font-bold text-brown-mid">{info ? info.address : 'Apple Maps has no details for this one right now.'}</span>
    </>
  );
  return (
    <li className="card space-y-2 p-3">
      {showType && <p className="text-[12px] font-black uppercase tracking-wide text-brown-mid">{PLACE_CATEGORIES[spot.category]?.label}</p>}
      {linked ? <Link href={`/app/places/${spot.id}`} className="block min-h-[44px]">{heading}</Link> : <div>{heading}</div>}
      {spot.wags + spot.growls === 0 ? <p className="text-[14px] font-extrabold text-brown-mid">No votes yet.</p> : (
        <div className="space-y-1">
          <Bar one="Wag" many="Wags" count={spot.wags} max={max} color="bg-[#4C9F70]" />
          <Bar one="Growl" many="Growls" count={spot.growls} max={max} color="bg-rose" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {mine === null && VOTE_OPTIONS.map((o) => (
          <button key={o.value} type="button" aria-label={`${o.label}, ${name}`} onClick={() => setVoting({ vote: o.value })} className="chip min-h-[44px] flex-1 justify-center px-4">{o.label}</button>
        ))}
        {mine && (
          <>
            <p className="flex-1 text-[14px] font-black text-brown">You {mine.vote === 'wag' ? 'wagged' : 'growled'}.</p>
            <button type="button" aria-label={`Edit your vote, ${name}`} onClick={() => setVoting({})} className="chip min-h-[44px] px-4">Edit your vote</button>
          </>
        )}
      </div>
      {linked && (howls.link
        ? <Link href={`/app/places/${spot.id}`} aria-label={`${howls.text}, ${name}`} className="flex min-h-[48px] items-center justify-between gap-2 rounded-3xl border-2 border-brown bg-[#FF5C8D] px-4 text-[15px] font-black text-brown shadow-[inset_0_-5px_0_#D63A6B] hover:brightness-95"><span>{howls.text}</span><span aria-hidden="true">›</span></Link>
        : <p className="text-[13px] font-bold text-brown-mid">{howls.text}</p>)}
      {voting && <VoteSheet uid={uid} spotId={spot.id} initial={voting.vote} onClose={() => setVoting(null)} />}
    </li>
  );
}
