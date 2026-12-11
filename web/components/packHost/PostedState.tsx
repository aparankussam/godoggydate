'use client';
// web/components/packHost/PostedState.tsx
// What the host sees right after posting (?new=1): "You're on the map", invite
// matches, share and calendar. Reuses the page's share and calendar handlers.

import type { PackDay } from '../../../shared/packDay';
import { formatPackDayWhen } from '../../../shared/packDay';
import { absoluteWhenLabel } from '../../../shared/packDayPlans';
import { PackDayPicture } from './PlanPicker';
import InviteMatches from './InviteMatches';

interface Props {
  event: PackDay;
  uid: string;
  dogPhoto: string | null;
  onShare: () => void;
  onCalendar: () => void;
  onSeePackDay: () => void;
  invited: ReadonlyMap<string, 'sending' | 'sent'>;
  onInvited: (matchId: string, status: 'sending' | 'sent' | null) => void;
}

const SECONDARY = 'btn-secondary flex min-h-[48px] flex-1 items-center justify-center px-3 py-2 text-[15px]';

export default function PostedState({ event, uid, dogPhoto, onShare, onCalendar, onSeePackDay, invited, onInvited }: Props) {
  const dog = event.hostDogName || 'Your dog';
  return (
    <div className="flex flex-col items-center gap-3.5 text-center">
      <PackDayPicture format={event.format} photo={dogPhoto} className="mt-2 h-[150px] w-[150px] rounded-full border-[3px] border-brown" />
      <div>
        <h1 className="font-display text-[38px] leading-none text-brown">You&apos;re on the map</h1>
        <p className="mt-2 text-[15px] font-extrabold text-brown-mid">{event.title} · {formatPackDayWhen(event)} · {event.placeName}</p>
      </div>
      <div className="w-full">
        <InviteMatches
          eventId={event.id}
          uid={uid}
          dogName={dog}
          title={event.title}
          whenLabel={absoluteWhenLabel(event.localDate, event.localTime)}
          invited={invited}
          onInvited={onInvited}
        />
      </div>
      <button type="button" onClick={onShare} className="btn-primary min-h-[54px] w-full py-3">Share the flyer</button>
      <div className="flex w-full gap-2.5">
        <button type="button" onClick={onCalendar} className={SECONDARY}>Add to calendar</button>
        <button type="button" onClick={onSeePackDay} className={SECONDARY}>See my Pack Day</button>
      </div>
    </div>
  );
}
