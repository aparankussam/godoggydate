'use client';
// web/components/packHost/HostSummary.tsx
// "Your Pack Day": what the host sees once it is posted. Header, the two tiles,
// place and check-in time, who's coming (with one note per dog), the chat and
// the actions. No "Edit details" (owner decision).

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import type { PackDay } from '../../../shared/packDay';
import { PACK_DAY_FORMATS, mapsSearchUrl } from '../../../shared/packDay';
import { dogMixSummary } from '../../../shared/packGroup';
import { absoluteWhenLabel, relativeWhenLabel } from '../../../shared/packDayPlans';
import { dogFactsLine, toHeadsUpDogs } from '../../lib/packDayAttendees';
import type { Attendee } from '../../lib/packDayAttendees';
import { attendeeTag, checkinTime, startsIn, timeSpan } from '../../../shared/packHostView';
import { latestPackDayMessage } from '../../lib/packDay';
import { PackDayPicture } from './PlanPicker';
import InviteMatches from './InviteMatches';

interface Props {
  event: PackDay;
  uid: string;
  attendees: Attendee[];
  nowMs: number;
  busy: boolean;
  onOpenDog: (uid: string) => void;
  onShare: () => void;
  onCalendar: () => void;
  onCancel: () => void;
  /** Event-day check-in ("I'm here" and the QR), kept above Cancel. */
  checkin?: ReactNode;
  /** Matches already invited this page view, shared with the posted screen. */
  invited: ReadonlyMap<string, 'sending' | 'sent'>;
  onInvited: (matchId: string, status: 'sending' | 'sent' | null) => void;
}

const TILE = 'rounded-2xl border-2 border-brown bg-cream px-3 py-2.5';
const TILE_LABEL = 'text-[11px] font-black uppercase tracking-[0.1em] text-brown-mid';

export default function HostSummary({ event, uid, attendees, nowMs, busy, onOpenDog, onShare, onCalendar, onCancel, checkin, invited, onInvited }: Props) {
  const [inviting, setInviting] = useState(false);
  const [latest, setLatest] = useState<{ text: string; fromUserId: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void latestPackDayMessage(event.id).then((m) => alive && setLatest(m));
    return () => { alive = false; };
  }, [event.id]);
  const latestFrom = latest && (latest.fromUserId === uid ? 'You' : attendees.find((a) => a.uid === latest.fromUserId)?.name);
  const host = attendees.find((a) => a.uid === event.hostUid);
  const dogs = toHeadsUpDogs(attendees).map((d) => d.profile);
  const count = event.attendeeUids.length;
  const dots = Array.from({ length: Math.min(event.capacity, 24) }, (_, i) => i < count);

  return (
    <div className="space-y-3.5">
      <div className="relative overflow-hidden rounded-[20px] border-2 border-brown">
        <PackDayPicture format={event.format} photo={host?.photo ?? null} className="h-[190px] w-full" />
        <span className="absolute right-3 top-3 rounded-full bg-brown px-3 py-1 text-[13px] font-black text-cream">You&apos;re hosting</span>
      </div>
      <div>
        <p className="text-[13px] font-black text-brown-mid">{PACK_DAY_FORMATS[event.format].label} · {relativeWhenLabel(event.localDate, event.localTime, new Date(nowMs))}</p>
        <h1 className="font-display text-[34px] leading-none text-brown break-words">{event.title}</h1>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className={TILE}>
          <p className={TILE_LABEL}>Starts in</p>
          <p className="font-display text-[26px] leading-[1.1] text-brown">{startsIn(event.startsAtMs, nowMs)}</p>
          <p className="text-[12px] font-extrabold text-brown-mid">{timeSpan(event.localTime, event.durationMinutes)}</p>
        </div>
        <div className={TILE}>
          <p className={TILE_LABEL}>Going</p>
          <p className="font-display text-[26px] leading-[1.1] text-brown">{count} of {event.capacity}</p>
          <div aria-hidden="true" className="mt-1 flex flex-wrap gap-[3px]">
            {dots.map((on, i) => <span key={i} className={`h-[11px] w-[11px] rounded-full border-[1.5px] border-brown ${on ? 'bg-brown' : 'bg-cream'}`} />)}
          </div>
        </div>
      </div>

      <div className={`${TILE} flex items-center gap-2.5`}>
        <div className="min-w-0 flex-1">
          <p className="break-words text-[15px] font-black text-brown">{event.placeName}</p>
          <p className="text-[12px] font-extrabold text-brown-mid">Check-in opens at {checkinTime(event.localTime)}</p>
          {event.note && <p className="mt-1 break-words text-[13px] font-extrabold text-brown">&ldquo;{event.note}&rdquo;</p>}
        </div>
        <a href={mapsSearchUrl(event)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center px-1 text-[13px] font-black text-brown underline decoration-2 underline-offset-4">Directions</a>
      </div>

      <section aria-labelledby="pd-going" className="rounded-[18px] border-2 border-brown bg-cream px-3.5 py-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="pd-going" className="font-display text-[22px] leading-none text-brown">Who&apos;s coming</h2>
        </div>
        {dogs.length > 0 && <p className="mt-1 text-[12px] font-extrabold text-brown-mid">{dogMixSummary(dogs)}</p>}
        <ul className="mt-1">
          {attendees.map((a) => {
            const tag = attendeeTag(a.dog);
            return (
              <li key={a.uid} className="border-t-[1.5px] border-dashed border-brown/35 first:border-t-0">
                <button type="button" onClick={() => onOpenDog(a.uid)} aria-label={`${a.name}: see their card`} className="flex min-h-[52px] w-full items-center gap-2.5 py-2 text-left">
                  {a.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.photo} alt="" className="h-[38px] w-[38px] flex-none rounded-full border-2 border-brown object-cover" />
                  ) : (
                    <span aria-hidden="true" className="flex h-[38px] w-[38px] flex-none items-center justify-center rounded-full border-2 border-brown bg-note font-display text-[15px] text-brown">{a.name.slice(0, 2)}</span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-black text-brown">{a.name}{a.uid === event.hostUid ? ' (you)' : ''}</span>
                    <span className="block truncate text-[12px] font-extrabold text-brown-mid">{dogFactsLine(a.dog)}</span>
                  </span>
                  {tag && <span className="max-w-[40%] flex-none truncate rounded-full border-2 border-brown bg-amber px-2.5 py-0.5 text-[11px] font-black text-brown">{tag}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <Link href={`/app/pack/chat/${event.id}`} className="flex min-h-[52px] items-center gap-2.5 rounded-[18px] border-2 border-brown bg-[#DCEEFB] px-3.5 py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-black text-brown">Pack Day chat</span>
          {latest && <span className="block truncate text-[13px] font-extrabold text-brown-mid">{latestFrom ? `${latestFrom}: ` : ''}{latest.text}</span>}
        </span>
        <span aria-hidden="true" className="text-xl font-black text-brown">›</span>
      </Link>

      {inviting && <InviteMatches eventId={event.id} uid={uid} dogName={event.hostDogName || 'Your dog'} title={event.title} whenLabel={absoluteWhenLabel(event.localDate, event.localTime)} invited={invited} onInvited={onInvited} emptyNote="No matches to invite yet. Share the flyer instead." />}

      <div className="flex gap-2.5">
        <button type="button" onClick={() => setInviting(true)} className="btn-primary min-h-[52px] flex-1 py-2.5">Invite more</button>
        <button type="button" onClick={onShare} className="btn-secondary min-h-[52px] flex-1 py-2.5">Share flyer</button>
      </div>

      {checkin}

      <div className="flex flex-wrap justify-center gap-4">
        <button type="button" onClick={onCalendar} className="min-h-[44px] text-[14px] font-black text-brown underline">Add to calendar</button>
        <button type="button" onClick={onCancel} disabled={busy} className="min-h-[44px] text-[14px] font-black text-red-700 underline disabled:opacity-60">Cancel Pack Day</button>
      </div>
    </div>
  );
}
