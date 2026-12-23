'use client';
// web/components/business/BusinessBookings.tsx
// The Bookings tab: new requests first, then suggestions waiting on the owner,
// confirmed bookings by day, and what owners have called off. Re-read on open, on focus, after each action
// and every minute while the page is visible. Times are the business's own.

import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { PhoneLink } from './ListingBits';
import { FormError, INPUT, LABEL, RadioChips } from '../neighbarkhood/formParts';
import { Icon } from '../icons';
import { businessBookingAction, businessBookings, otherZone, type BusinessBookingAction } from '../../lib/business';
import { getPrimaryRenderablePhoto } from '../../lib/photos';
import { placeErrorMessage } from '../../lib/places';
import { getFirebase } from '../../shared/utils/firebase';
import { bookingWindow, BUSINESS_TEXT, formatBookingWhen, formatClock, timeZoneName } from '../../../shared/business';
import type { Booking, Business } from '../../../shared/business';
import { dogSummaryLine } from '../../../shared/dogLabels';
import { uniqueTemperament } from '../../../shared/temperament';

const FIELD = `${INPUT} min-h-[44px]`;
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const BUTTON = 'chip min-h-[44px] px-4';
const PRIMARY = 'btn-primary min-h-[44px] px-6 py-1.5 text-[18px] disabled:opacity-50';
const HEADING = 'font-display text-[22px] leading-none text-brown';
const HINT = 'text-[14px] font-extrabold text-brown-mid';
const FAILED = 'That didn’t go through. Check your connection and try again.';

type Kind = 'request' | 'waiting' | 'confirmed';

/** The dog's first photo and temperament, read live: the booking holds only what it was then. */
function useDogGlance(dogId: string) {
  const [glance, setGlance] = useState<{ photo: string | null; tags: string[]; failed?: boolean }>({ photo: null, tags: [] });
  useEffect(() => {
    let stale = false;
    getDoc(doc(getFirebase().db, 'dogs', dogId))
      .then((snap) => {
        const d = snap.data();
        if (stale || !d) return;
        setGlance({
          photo: Array.isArray(d.photos) ? getPrimaryRenderablePhoto(d.photos) : null,
          tags: Array.isArray(d.temperament) ? uniqueTemperament(d.temperament.filter((t: unknown): t is string => typeof t === 'string')) : [],
        });
      })
      .catch(() => { if (!stale) setGlance({ photo: null, tags: [], failed: true }); });
    return () => { stale = true; };
  }, [dogId]);
  return glance;
}

function Card({ booking: b, kind, business, onDone }: { booking: Booking; kind: Kind; business: Business; onDone: () => Promise<void> }) {
  const glance = useDogGlance(b.dogId);
  const [form, setForm] = useState<'propose' | 'decline' | 'cancel' | null>(null);
  const [pick, setPick] = useState('');
  const [date, setDate] = useState(b.localDate);
  const [time, setTime] = useState(b.localTime);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const team = business.team.filter((m) => m.active);
  // The picker is only for a booking that names nobody on the team now.
  const needsPick = team.length > 0 && !team.some((m) => m.id === b.teamMemberId);
  const teamMemberId = needsPick ? pick || null : null;
  const expired = kind !== 'confirmed' && b.expiresAtMs !== null && b.expiresAtMs <= Date.now();
  const done = kind === 'confirmed' && b.startsAtMs <= Date.now();
  // The same day and time is no suggestion; the server refuses it too.
  const unchanged = date === b.localDate && time === b.localTime && business.timeZone === b.timeZone;
  const canMove = business.status === 'live';
  const owner = b.ownerFirstName;
  const picker = needsPick && (
    <div>
      <p className={LABEL}>Who will take it?</p>
      <RadioChips label="Who will take it?" options={team.map((m) => ({ value: m.id, label: m.name }))} value={pick || null} onChange={setPick} />
    </div>
  );

  async function act(input: BusinessBookingAction) {
    if (busy.current) return;
    busy.current = true; setSending(true); setError(null);
    try { await businessBookingAction(b.id, input); setForm(null); }
    catch (failure) { setError(placeErrorMessage(failure, FAILED)); }
    await onDone();
    busy.current = false; setSending(false);
  }
  const note = (
    <div>
      <label className={LABEL} htmlFor={`m-${b.id}`}>Message (optional)</label>
      <textarea id={`m-${b.id}`} rows={2} value={message} maxLength={BUSINESS_TEXT.message} onChange={(e) => setMessage(e.target.value)} className={INPUT} />
    </div>
  );
  const open = (next: 'propose' | 'decline' | 'cancel' | null) => { setForm(next); setMessage(''); setError(null); };

  return (
    <li className="card space-y-2 p-4">
      <div className="flex items-start gap-3">
        {glance.photo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={glance.photo} alt={`Photo of ${b.dog.name}`} className="h-16 w-16 flex-none rounded-2xl border-2 border-brown object-cover" />
          : <span aria-hidden="true" className="flex h-16 w-16 flex-none items-center justify-center rounded-2xl border-2 border-brown bg-note text-brown"><Icon name="dog" size={32} /></span>}
        <div className="min-w-0 flex-1">
          <p className="break-words font-display text-[20px] leading-tight text-brown">{b.dog.name}</p>
          <p className="break-words text-[13px] font-bold text-brown-mid">{dogSummaryLine(b.dog)}</p>
          {glance.failed && <p className="text-[13px] font-extrabold text-brown-mid">Temperament didn’t load. Reload to check it.</p>}
          {glance.tags.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-1">
              {glance.tags.map((t) => <span key={t} className="rounded-full border-2 border-brown px-2 text-[12px] font-black text-brown">{t}</span>)}
            </p>
          )}
        </div>
      </div>
      <p className="break-words text-[15px] font-black text-brown">{b.serviceName} · {kind === 'confirmed' ? formatClock(b.localTime) : formatBookingWhen(b)}</p>
      {(team.length > 0 || b.teamMemberName) && <p className="text-[14px] font-bold text-brown">With {b.teamMemberName ?? 'Anyone'}</p>}
      <p className="flex flex-wrap items-center gap-x-2 text-[15px] font-bold text-brown">
        <span className="break-words">{owner}</span>
        {b.ownerPhone && <PhoneLink phone={b.ownerPhone} className="inline-flex min-h-[44px] items-center underline underline-offset-2" />}
      </p>
      {b.note && <p className="whitespace-pre-line break-words text-[15px] font-bold text-brown">“{b.note}”</p>}

      {kind === 'waiting' && (
        <p className={HINT}>
          {expired ? 'The time you suggested has expired.' : `Waiting for ${owner} to accept or turn down this time. If they turn it down, the booking is cancelled.`}
        </p>
      )}
      {kind === 'request' && expired && <p className={HINT}>This request has expired. Suggest another time.</p>}
      {done && <p className="text-[15px] font-black text-brown">Done</p>}
      {kind === 'request' && picker}

      {!form && kind === 'request' && (
        <div className="flex flex-wrap gap-2">
          {!expired && <button type="button" disabled={sending || (needsPick && !pick)} onClick={() => void act({ action: 'confirm', teamMemberId })} className={PRIMARY}>Confirm</button>}
          <button type="button" disabled={sending} onClick={() => open('propose')} className={BUTTON}>Suggest another time</button>
          <button type="button" disabled={sending} onClick={() => open('decline')} className={BUTTON}>Decline</button>
        </div>
      )}
      {!form && (kind === 'waiting' || (kind === 'confirmed' && !done)) && (
        <div className="flex flex-wrap gap-2">
          {kind === 'confirmed' && canMove && <button type="button" disabled={sending} onClick={() => open('propose')} className={BUTTON}>Suggest another time</button>}
          <button type="button" disabled={sending} onClick={() => open('cancel')} className={BUTTON}>Cancel</button>
        </div>
      )}

      {form === 'propose' && (
        <form
          onSubmit={(e) => { e.preventDefault(); void act({ action: 'propose', teamMemberId, localDate: date, localTime: time, message: message.trim() }); }}
          className="space-y-2 rounded-2xl border-2 border-brown p-3"
        >
          {/* Side by side only where there's room: half a phone clips the date's year. */}
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className={LABEL} htmlFor={`d-${b.id}`}>New day</label>
              <input id={`d-${b.id}`} type="date" required value={date} min={bookingWindow(Date.now(), business.timeZone).firstDate} onChange={(e) => setDate(e.target.value)} className={FIELD} />
            </div>
            <div>
              <label className={LABEL} htmlFor={`t-${b.id}`}>New time</label>
              <select id={`t-${b.id}`} value={time} onChange={(e) => setTime(e.target.value)} className={FIELD}>
                {(TIMES.includes(b.localTime) ? TIMES : [b.localTime, ...TIMES]).map((t) => <option key={t} value={t}>{formatClock(t)}</option>)}
              </select>
            </div>
          </div>
          {kind === 'confirmed' && picker}
          {note}
          <p className={HINT}>
            {unchanged && 'Change the day or time to send. '}
            {kind === 'confirmed' && 'Their booked time is given up when you send this. '}If {owner} turns it down, the booking is cancelled.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={sending || !date || unchanged || (needsPick && !pick)} className={PRIMARY}>Send suggestion</button>
            <button type="button" onClick={() => open(null)} className={BUTTON}>Never mind</button>
          </div>
        </form>
      )}
      {(form === 'decline' || form === 'cancel') && (
        <form onSubmit={(e) => { e.preventDefault(); void act({ action: form, message: message.trim() }); }} className="space-y-2 rounded-2xl border-2 border-brown p-3">
          {form === 'cancel' && <p className="text-[15px] font-black text-brown">Cancel this booking? {owner} will be told.</p>}
          {note}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={sending} className={PRIMARY}>{form === 'cancel' ? 'Cancel booking' : 'Decline request'}</button>
            <button type="button" onClick={() => open(null)} className={BUTTON}>Never mind</button>
          </div>
        </form>
      )}
      <FormError>{error}</FormError>
    </li>
  );
}

export default function BusinessBookings({ business, onCount }: { business: Business; onCount: (newRequests: number) => void }) {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const { bookings: found } = await businessBookings(business.id);
      if (mine === latest.current) { setBookings(found); setFailed(false); }
    } catch {
      if (mine === latest.current) setFailed(true);
    }
  }, [business.id]);

  useEffect(() => {
    void load();
    const again = () => { if (document.visibilityState === 'visible') void load(); };
    const timer = window.setInterval(again, 60_000);
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [load]);

  const all = bookings ?? [];
  // A request whose time has gone by has nothing left to answer; the sweep will mark it expired.
  const requests = all.filter((b) => b.status === 'requested' && b.startsAtMs > Date.now());
  const waiting = all.filter((b) => b.status === 'proposed');
  const days = new Map<string, Booking[]>();
  for (const b of all.filter((x) => x.status === 'confirmed')) {
    const day = formatBookingWhen(b).split(' · ')[0];
    days.set(day, [...(days.get(day) ?? []), b]);
  }
  // Without a line here an owner's cancellation just takes the card away, and the free time goes unnoticed.
  const calledOff = all.filter((b) => b.status === 'cancelled' && b.cancelledBy === 'owner' && b.startsAtMs > Date.now());
  useEffect(() => { onCount(requests.length); }, [requests.length, onCount]);

  if (!bookings) {
    return failed
      ? <FormError>Couldn’t load your bookings. Check your connection and reload.</FormError>
      : <p role="status" className="py-4 text-center text-[15px] font-extrabold text-brown-mid">Loading…</p>;
  }
  const cards = (list: Booking[], kind: Kind) => (
    <ul className="space-y-3">{list.map((b) => <Card key={b.id} booking={b} kind={kind} business={business} onDone={load} />)}</ul>
  );
  return (
    <div className="space-y-5">
      {failed && <FormError>Couldn’t refresh your bookings. Check your connection.</FormError>}
      {business.status === 'suspended' && <p className="card p-4 text-[15px] font-black text-brown">Your listing is paused. Bookings you confirmed are still on.</p>}
      {otherZone(business.timeZone) && <p className={HINT}>Times are your business’s local time ({timeZoneName(business.timeZone)}).</p>}
      {requests.length > 0 && (
        <section className="space-y-3">
          <h2 className={HEADING}>New requests ({requests.length})</h2>
          {cards(requests, 'request')}
        </section>
      )}
      {waiting.length > 0 && (
        <section className="space-y-3">
          <h2 className={HEADING}>Waiting for the owner</h2>
          {cards(waiting, 'waiting')}
        </section>
      )}
      {days.size > 0 && (
        <section className="space-y-3">
          <h2 className={HEADING}>Confirmed</h2>
          {Array.from(days, ([day, list]) => (
            <div key={day} className="space-y-3">
              <h3 className="font-display text-[18px] leading-none text-brown">{day}</h3>
              {cards(list, 'confirmed')}
            </div>
          ))}
        </section>
      )}
      {calledOff.length > 0 && (
        <section className="space-y-3">
          <h2 className={HEADING}>Cancelled by the owner</h2>
          <ul className="space-y-3">
            {calledOff.map((b) => (
              <li key={b.id} className="card p-4">
                <p className="break-words text-[15px] font-black text-brown">{b.ownerFirstName} cancelled {b.dog.name}’s {b.serviceName}</p>
                <p className="text-[14px] font-bold text-brown">{formatBookingWhen(b)}{b.teamMemberName ? ` · with ${b.teamMemberName}` : ''}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {requests.length === 0 && waiting.length === 0 && days.size === 0 && calledOff.length === 0 && <p className="text-[15px] font-bold text-brown-mid">No bookings yet.</p>}
    </div>
  );
}
