'use client';
// web/components/business/BookingRequest.tsx
// What an owner fills in to ask one business for a time. Times are the business's
// own clock, and the server decides which ones are open.

import { useEffect, useRef, useState } from 'react';
import { PhoneLink } from './ListingBits';
import { FormError, INPUT, LABEL, RadioChips } from '../neighbarkhood/formParts';
import { bookingSlots, otherZone, requestBooking, type BookingSlots } from '../../lib/business';
import { placeErrorMessage } from '../../lib/places';
import { BUSINESS_TEXT, formatBookingWhen, formatClock, formatFromPrice, timeZoneName } from '../../../shared/business';
import type { Business } from '../../../shared/business';

const FIELD = `${INPUT} min-h-[44px]`;
const HINT = 'text-[14px] font-extrabold text-brown-mid';

export default function BookingRequest({ business, dog, onSent }: {
  business: Business; dog: { dogId: string; name: string }; onSent: () => void;
}) {
  const [serviceId, setServiceId] = useState('');
  const [member, setMember] = useState('');                  // '' is "Anyone"
  const [dateText, setDateText] = useState('');              // '' is the first day the server offers
  const [time, setTime] = useState('');
  const [slots, setSlots] = useState<(BookingSlots & { key: string }) | null>(null);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const [firstName, setFirstName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const services = business.services.filter((s) => s.active);
  const team = business.team.filter((m) => m.active);
  const service = services.find((s) => s.id === serviceId);
  const bookable = !!service?.bookable;
  // A day typed outside what the server offers (a half-typed year, say) asks for nothing.
  const inWindow = !!dateText && !!slots && dateText >= slots.firstDate && dateText <= slots.lastDate;
  const outside = !!dateText && !!slots && !inWindow;
  const wanted = inWindow ? dateText : null;
  const key = `${serviceId}|${member}|${wanted ?? ''}|${again}`;
  const current = slots && slots.key === key ? slots : null;
  const picked = current?.times.includes(time) ? time : '';
  const closedThatDay = !!current && !business.hours[new Date(`${current.date}T00:00:00Z`).getUTCDay()];

  useEffect(() => {
    if (!bookable || outside) return undefined;
    let stale = false;
    setSlotError(null);
    bookingSlots({ businessId: business.id, serviceId, teamMemberId: member || null, date: wanted })
      .then((r) => { if (!stale) setSlots({ ...r, key }); })
      .catch((failure) => { if (!stale) setSlotError(placeErrorMessage(failure, 'Couldn’t load open times. Check your connection and try again.')); });
    return () => { stale = true; };
  }, [business.id, serviceId, member, wanted, key, bookable, outside]);
  // "Request sent." is for the moment; the booking's card says where it stands from then on.
  useEffect(() => {
    if (!sent) return undefined;
    const timer = window.setTimeout(() => setSent(false), 6000);
    return () => window.clearTimeout(timer);
  }, [sent]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current || !current || !picked || !consent || !firstName.trim()) return;
    busy.current = true; setSending(true); setError(null); setSent(false);
    try {
      await requestBooking({
        businessId: business.id, serviceId, teamMemberId: member || null, dogId: dog.dogId, localDate: current.date, localTime: picked,
        firstName: firstName.trim(), phone: phone.trim(), note: note.trim(), consent: true,
      });
      setServiceId(''); setMember(''); setDateText(''); setTime(''); setNote(''); setConsent(false); setSent(true);
      onSent();
    } catch (failure) {
      setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.'));
      if ((failure as { code?: string }).code === 'functions/failed-precondition') { setTime(''); setAgain((n) => n + 1); }   // the times may have changed
    }
    busy.current = false; setSending(false);
  }

  return (
    <section className="card space-y-3 p-4">
      <h2 className="break-words font-display text-[22px] leading-tight text-brown">Booking for {dog.name}</h2>
      {sent && <p role="status" className="text-[15px] font-black text-brown">Request sent.</p>}
      {services.length === 0 ? (
        <p className="text-[15px] font-bold text-brown">No services to book here yet. Call {business.name} on <PhoneLink phone={business.phone} className="inline-flex min-h-[44px] items-center underline underline-offset-2" />.</p>
      ) : (
        <div role="group" aria-label="Services" className="flex flex-col gap-2">
          {services.map((s) => (
            <button
              key={s.id} type="button" aria-pressed={s.id === serviceId}
              onClick={() => { setServiceId(s.id); setTime(''); setSent(false); setError(null); }}
              className={`flex min-h-[48px] w-full flex-wrap items-center justify-between gap-x-3 rounded-2xl border-2 border-brown px-3 py-2 text-left ${s.id === serviceId ? 'bg-brown text-cream' : 'bg-cream text-brown'}`}
            >
              <span className="min-w-0 break-words text-[15px] font-black">{s.name}</span>
              <span className="text-[13px] font-extrabold">{[`${s.minutes} min`, formatFromPrice(s.priceFromCents), s.bookable ? '' : 'Call us'].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      )}

      {service && !service.bookable && (
        <p className="text-[15px] font-bold text-brown">Call {business.name} on <PhoneLink phone={business.phone} className="inline-flex min-h-[44px] items-center underline underline-offset-2" /> to book this one.</p>
      )}

      {service && bookable && (
        <form onSubmit={send} className="space-y-3">
          {team.length > 0 && (
            <div>
              <p className={LABEL}>Who with?</p>
              {/* With no day chosen, another person's first open day can differ: the time is picked again. */}
              <RadioChips label="Team member" options={[{ value: '', label: 'Anyone' }, ...team.map((m) => ({ value: m.id, label: m.name }))]} value={member} onChange={(v) => { setMember(v); if (!dateText) setTime(''); }} />
            </div>
          )}
          <div>
            <label className={LABEL} htmlFor="book-date">Day</label>
            <input
              id="book-date" type="date" value={dateText || slots?.date || ''} min={slots?.firstDate} max={slots?.lastDate}
              onChange={(e) => setDateText(e.target.value)} className={FIELD}
            />
          </div>
          {otherZone(business.timeZone) && <p className={HINT}>Times are {business.name}’s local time ({timeZoneName(business.timeZone)}).</p>}
          <div>
            <p className={LABEL}>Time</p>
            {outside && <p className={HINT}>Pick a day in the next few months.</p>}
            {!outside && !current && !slotError && <p role="status" className={HINT}>Looking for open times…</p>}
            {current && current.times.length === 0 && (
              <p className={HINT}>{closedThatDay ? `${business.name} is closed that day.` : 'No open times that day.'} Try another.</p>
            )}
            {current && current.times.length > 0 && (
              <RadioChips label="Time" options={current.times.map((t) => ({ value: t, label: formatClock(t) }))} value={picked || null} onChange={setTime} />
            )}
          </div>
          <FormError>{slotError}</FormError>
          {slotError && <button type="button" onClick={() => setAgain((n) => n + 1)} className="min-h-[44px] rounded-2xl border-2 border-brown bg-cream px-4 text-[15px] font-black text-brown">Try again</button>}
          <div>
            <label className={LABEL} htmlFor="book-name">Your first name</label>
            <input id="book-name" value={firstName} maxLength={BUSINESS_TEXT.personName} autoComplete="given-name" required onChange={(e) => setFirstName(e.target.value)} className={FIELD} />
          </div>
          <div>
            <label className={LABEL} htmlFor="book-phone">Your phone (optional)</label>
            <input id="book-phone" type="tel" value={phone} maxLength={BUSINESS_TEXT.phone} autoComplete="tel" aria-describedby="book-phone-hint" onChange={(e) => setPhone(e.target.value)} className={FIELD} />
            <p id="book-phone-hint" className={HINT}>So they can call when {dog.name} is ready.</p>
          </div>
          <div>
            <label className={LABEL} htmlFor="book-note">Note (optional)</label>
            <textarea id="book-note" rows={3} value={note} maxLength={BUSINESS_TEXT.note} onChange={(e) => setNote(e.target.value)} className={INPUT} />
          </div>
          <label className="flex min-h-[44px] items-start gap-3 text-[15px] font-bold text-brown">
            <input type="checkbox" checked={consent} required onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-6 w-6 shrink-0 accent-brown" />
            <span>Share {dog.name}’s profile and these details with {business.name}</span>
          </label>
          <FormError>{error}</FormError>
          <button type="submit" disabled={sending || !picked || !consent || !firstName.trim()} className="btn-primary min-h-[48px] w-full disabled:opacity-50">
            {sending ? 'Sending…' : picked && current ? `Request ${formatBookingWhen({ localDate: current.date, localTime: picked })}` : 'Request a time'}
          </button>
        </form>
      )}
    </section>
  );
}
