'use client';
// web/components/business/MyBookings.tsx
// The caller's bookings with one business: where each stands and what they can
// still do about it. Re-read on open, on focus and after each action.

import { useCallback, useEffect, useRef, useState } from 'react';
import ConfirmDialog from '../neighbarkhood/ConfirmDialog';
import { PhoneLink } from './ListingBits';
import { FormError } from '../neighbarkhood/formParts';
import { dogBookings, otherZone, ownerBookingAction, type DogBooking } from '../../lib/business';
import { placeErrorMessage } from '../../lib/places';
import { formatBookingWhen, isOpenStatus, timeZoneName } from '../../../shared/business';

const BUTTON = 'chip min-h-[44px] px-4';
const LINE = 'text-[15px] font-black text-brown';

function Card({ booking: b, onDone }: { booking: DogBooking; onDone: () => Promise<void> }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<'cancel' | 'turndown' | 'withdraw' | null>(null);
  const busy = useRef(false);
  const past = b.startsAtMs <= Date.now();
  // Nothing can be done about a request whose time has gone by; the sweep will mark it expired.
  const status = isOpenStatus(b.status) && past ? 'expired' : b.status;
  const when = formatBookingWhen(b);
  const upcoming = status === 'confirmed' && !past;

  async function act(action: 'accept' | 'cancel') {
    if (busy.current) return;
    busy.current = true; setSending(true); setError(null);
    try { await ownerBookingAction(b.id, action); }
    catch (failure) { setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.')); }
    await onDone();
    busy.current = false; setSending(false);
  }

  return (
    <li className="card space-y-1.5 p-4">
      <p className="break-words text-[15px] font-extrabold text-brown-mid">{b.serviceName}{b.teamMemberName ? ` · with ${b.teamMemberName}` : ''}</p>
      {status !== 'proposed' && !upcoming && <p className={LINE}>{when}</p>}
      {status === 'requested' && <p className={LINE}>Waiting for {b.businessName} to confirm</p>}
      {status === 'proposed' && <p className={LINE}>{b.businessName} suggested {when}</p>}
      {status === 'confirmed' && <p className={LINE}>{past ? 'Done' : `Confirmed · ${when}`}</p>}
      {status === 'declined' && <p className={LINE}>{b.businessName} couldn’t take this one</p>}
      {status === 'expired' && <p className={LINE}>This one expired. Call {b.businessName} on <PhoneLink phone={b.businessPhone} className="inline-flex min-h-[44px] items-center underline underline-offset-2" />.</p>}
      {status === 'cancelled' && <p className={LINE}>{b.cancelledBy === 'founder' ? 'GoDoggyDate' : b.businessName} cancelled this booking.</p>}
      {b.businessMessage && (status === 'proposed' || status === 'declined' || status === 'cancelled') && (
        <p className="whitespace-pre-line break-words text-[15px] font-bold text-brown">“{b.businessMessage}”</p>
      )}
      {status === 'proposed' && <p className="text-[14px] font-extrabold text-brown-mid">“No thanks” cancels the whole booking.</p>}
      <FormError>{error}</FormError>
      {status === 'requested' && <button type="button" disabled={sending} onClick={() => setAsking('withdraw')} className={BUTTON}>Cancel request</button>}
      {status === 'proposed' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={sending} onClick={() => void act('accept')} className="btn-primary min-h-[44px] px-6 py-1.5 text-[18px]">Accept</button>
          <button type="button" disabled={sending} onClick={() => setAsking('turndown')} className={BUTTON}>No thanks</button>
        </div>
      )}
      {upcoming && <button type="button" disabled={sending} onClick={() => setAsking('cancel')} className={BUTTON}>Cancel booking</button>}
      {asking && (
        <ConfirmDialog
          title={asking === 'turndown' ? 'Turn down this time?' : asking === 'withdraw' ? 'Cancel this request?' : 'Cancel this booking?'}
          body={asking === 'turndown'
            ? 'This cancels the whole booking. To get a different time, send a new request.'
            : `${b.businessName} will be told.`}
          confirm={asking === 'withdraw' ? 'Cancel request' : 'Cancel booking'} destructive
          onConfirm={() => void act('cancel')} onClose={() => setAsking(null)}
        />
      )}
    </li>
  );
}

export default function MyBookings({ dogId, businessId, version }: { dogId: string; businessId: string; version: number }) {
  const [bookings, setBookings] = useState<DogBooking[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const scroll = useRef(false);
  const section = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const { bookings: found } = await dogBookings(dogId, businessId);
      if (mine === latest.current) { setBookings(found); setFailed(false); }
    } catch {
      if (mine === latest.current) setFailed(true);
    }
  }, [dogId, businessId]);

  useEffect(() => {
    if (version) scroll.current = true;       // a request was just sent: show where it went
    void load();
  }, [load, version]);
  useEffect(() => {
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);
  useEffect(() => {
    if (!scroll.current || !section.current) return;
    scroll.current = false;
    section.current.scrollIntoView({ block: 'start' });
    section.current.focus({ preventScroll: true });
  }, [bookings]);

  // The owner already knows about a booking they cancelled.
  const shown = (bookings ?? []).filter((b) => b.cancelledBy !== 'owner');
  if (failed && !bookings) return <FormError>Couldn’t load your bookings. Check your connection and reload.</FormError>;
  if (shown.length === 0) return null;
  const first = shown[0];
  return (
    <section ref={section} tabIndex={-1} aria-label="Your bookings" className="space-y-3 outline-none">
      <h2 className="font-display text-[22px] leading-none text-brown">Your bookings</h2>
      {failed && <FormError>Couldn’t refresh your bookings. Check your connection.</FormError>}
      {!first.businessListed && (
        <p className={LINE}>{first.businessName} is no longer listed here. Call them on <PhoneLink phone={first.businessPhone} className="inline-flex min-h-[44px] items-center underline underline-offset-2" />.</p>
      )}
      {otherZone(first.timeZone) && <p className="text-[14px] font-extrabold text-brown-mid">Times are {first.businessName}’s local time ({timeZoneName(first.timeZone)}).</p>}
      <ul className="space-y-3">
        {shown.map((b) => <Card key={b.id} booking={b} onDone={load} />)}
      </ul>
    </section>
  );
}
