'use client';
// web/components/discover/JoinSheet.tsx
// "I'm in" from Today's drop: the Pack Day rules, the agree box and Join.
// Mirrors mobile/components/discover/JoinSheet.tsx.

import { useState } from 'react';
import PackDayAgree from '../PackDayAgree';
import { Sheet } from '../spots/VoteSheet';
import { joinPackDay, packDayErrorMessage } from '../../lib/packDay';
import { trackEvent } from '../../lib/analytics';
import { formatPackDayWhen, type PackDay } from '../../../shared/packDay';

interface Props { event: PackDay | null; onClose: () => void; onJoined: (event: PackDay) => void }

export default function JoinSheet({ event, ...rest }: Props) {
  // Mounted per event, so the agreement never carries from one to the next.
  return event ? <Join key={event.id} event={event} {...rest} /> : null;
}

function Join({ event, onClose, onJoined }: Props & { event: PackDay }) {
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    if (busy || !accepted) return;
    setBusy(true);
    setError(null);
    trackEvent('packday_rsvp', { eventId: event.id, via: 'drop' });
    try {
      await joinPackDay(event.id);
      onJoined(event);
    } catch (failure) {
      setError(packDayErrorMessage(failure, 'We couldn’t save your spot. Try again.'));
      setBusy(false);
    }
  }

  return (
    <Sheet title={event.title} onClose={onClose}>
      <p className="text-[15px] font-black">{formatPackDayWhen(event)} · {event.placeName}</p>
      <PackDayAgree accepted={accepted} onChange={setAccepted} />
      {error && <p role="alert" className="rounded-xl border-2 border-brown bg-cream px-4 py-3 text-[15px] font-black">{error}</p>}
      <button type="button" onClick={join} disabled={busy || !accepted} className="btn-primary min-h-[52px] w-full py-3 disabled:opacity-60">
        {busy ? 'Saving…' : 'Join'}
      </button>
      <button type="button" onClick={onClose} className="btn-secondary min-h-[44px] w-full py-2 text-[15px]">Not now</button>
    </Sheet>
  );
}
