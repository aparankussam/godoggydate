'use client';
// web/components/admin/AdminBusiness.tsx
// One business, opened from the founder's list: who signed it up, the founder's
// decision, its listing in the form the business itself uses, and what is booked.

import { useState } from 'react';
import Link from 'next/link';
import BusinessSetup from '../business/BusinessSetup';
import { PhoneLink } from '../business/ListingBits';
import { INPUT, LABEL } from '../neighbarkhood/formParts';
import { otherZone, type AdminAction, type AdminBooking, type AdminBusiness as Row } from '../../lib/business';
import { BUSINESS_TEXT, formatBookingWhen, formatClock, formatFromPrice, lateRequests, timeZoneName, type Business } from '../../../shared/business';
import { PLACE_CATEGORIES } from '../../../shared/places';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const STATUS = { pending: 'Waiting for you', live: 'Live', suspended: 'Suspended', rejected: 'Sent back' };
export const TEXT = 'break-words text-[15px] font-bold text-brown';
const HINT = 'text-[14px] font-extrabold text-brown-mid';
const BUTTON = 'min-h-[48px] flex-1 disabled:opacity-50';
const CHIP = 'chip min-h-[44px] px-4';
const FLAG = 'rounded-full bg-amber px-2.5 py-0.5 text-[13px] font-black text-brown';

const servicesLine = (b: Business) => b.services.filter((s) => s.active)
  .map((s) => [s.name, `${s.minutes} min`, formatFromPrice(s.priceFromCents), s.bookable ? 'Book' : 'Call us'].filter(Boolean).join(', '))
  .join('; ') || 'none yet';
const hoursLine = (b: Business) => b.hours.map((d, i) => d && `${DAYS[i]} ${formatClock(d.open)}–${formatClock(d.close)}`).filter(Boolean).join('; ') || 'none yet';

/** What the founder should know before anything else. */
export function Flags({ row }: { row: Row }) {
  const { business: b, bookings } = row;
  const late = lateRequests(bookings, Date.now());
  const missing = [!b.services.some((s) => s.active) && 'services', !b.hours.some(Boolean) && 'hours'].filter(Boolean).join(' or ');
  const flags = [
    late.count > 0 && `${late.count === 1 ? '1 request waiting' : `${late.count} requests waiting up to`} ${late.hours} hours`,
    missing && (b.status === 'live' || b.status === 'pending') && `No ${missing} yet`,
    b.status === 'live' && !row.notificationsOn && 'Notifications off',
  ].filter(Boolean);
  if (!flags.length) return null;
  return <p className="flex flex-wrap gap-1.5">{flags.map((f) => <span key={String(f)} className={FLAG}>{f}</span>)}</p>;
}

export function BackToList({ unsaved }: { unsaved?: boolean }) {
  return (
    <Link
      href="/admin" className="inline-flex min-h-[44px] items-center text-[15px] font-black text-brown underline underline-offset-2"
      onClick={(e) => { if (unsaved && !window.confirm('Leave without saving your changes?')) e.preventDefault(); }}
    >
      ← Businesses
    </Link>
  );
}

function Decide({ busy, unsaved, act }: { busy: boolean; unsaved: boolean; act: (action: AdminAction, reason?: string) => void }) {
  const [sendingBack, setSendingBack] = useState(false);
  const [reason, setReason] = useState('');
  if (!sendingBack) {
    return (
      <>
        <div className="flex gap-2">
          <button type="button" disabled={busy || unsaved} onClick={() => act('approve')} className={`btn-primary ${BUTTON}`}>Approve</button>
          <button type="button" disabled={busy} onClick={() => setSendingBack(true)} className={`btn-secondary ${BUTTON}`}>Send back</button>
        </div>
        {unsaved && <p role="status" className={HINT}>Save your changes first, then approve it.</p>}
      </>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); act('reject', reason.trim() || undefined); }} className="space-y-2">
      <label className={LABEL} htmlFor="why">Why? The business sees this (optional)</label>
      <textarea id="why" rows={3} autoFocus maxLength={BUSINESS_TEXT.message} value={reason} onChange={(e) => setReason(e.target.value)} className={INPUT} />
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`btn-primary ${BUTTON}`}>Send back</button>
        <button type="button" disabled={busy} onClick={() => setSendingBack(false)} className={`btn-secondary ${BUTTON}`}>Cancel</button>
      </div>
    </form>
  );
}

function bookingStatus(k: AdminBooking) {
  if (k.status !== 'requested') return k.status === 'confirmed' ? 'Confirmed' : 'New time sent';
  const { hours } = lateRequests([k], Date.now());
  return hours ? `Waiting ${hours} hours` : 'Waiting';
}

export default function AdminBusiness({ row, sameAs, busy, act, reload }: {
  row: Row; sameAs: string; busy: boolean; act: (action: AdminAction, reason?: string) => void; reload: () => Promise<void>;
}) {
  const b = row.business;
  const [unsaved, setUnsaved] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    const url = `${window.location.origin}/b/${b.id}`;
    try { await navigator.clipboard.writeText(url); setCopied(true); }
    catch { window.prompt('Copy this link:', url); }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <BackToList unsaved={unsaved} />
        <h1 className="break-words font-display text-[28px] leading-tight text-brown">{b.name}</h1>
        <p className={TEXT}>{PLACE_CATEGORIES[b.category].label} · {b.city}, {b.state} · {timeZoneName(b.timeZone)} · {STATUS[b.status]}</p>
        <Flags row={row} />
        <div className="flex flex-wrap gap-2 pt-1">
          {b.status === 'live' && <a href={`/b/${b.id}`} target="_blank" rel="noopener" className={CHIP}>Their page</a>}
          {b.status === 'live' && <button type="button" onClick={() => void copy()} className={CHIP}>{copied ? 'Copied' : 'Copy link'}</button>}
          {b.phone && <PhoneLink phone={b.phone} className={CHIP}>Call {b.phone}</PhoneLink>}
        </div>
      </div>

      <section className="card space-y-2 p-4">
        <p className={TEXT}>
          {row.managerName ? <>Signed up by {row.managerName}{row.managerRole && ` (${row.managerRole})`} · {row.managerEmail ?? 'no email'}</> : 'The account that ran this business was deleted.'}
        </p>
        {row.managerName && b.status !== 'live' && <p className={TEXT}>{row.notificationsOn ? 'Notifications on' : 'Notifications off on their devices'}</p>}
        {sameAs && <p className="break-words text-[15px] font-black text-brown">Same Apple place as {sameAs}</p>}
        {b.status === 'rejected' && (
          <>
            {b.rejectReason && <p className={TEXT}>You said: {b.rejectReason}</p>}
            <p className={TEXT}>You sent this back. It waits here until they send it again.</p>
          </>
        )}
        {b.status === 'pending' && (
          <>
            <p className={TEXT}>Services: {servicesLine(b)}</p>
            <p className={TEXT}>Hours: {hoursLine(b)}</p>
            {b.team.length > 0 && <p className={TEXT}>Team: {b.team.filter((m) => m.active).map((m) => m.name).join(', ')}</p>}
            <Decide busy={busy} unsaved={unsaved} act={act} />
          </>
        )}
      </section>

      <BusinessSetup business={b} onUnsaved={setUnsaved} founder={{ notified: row.notificationsOn, reload }} />

      <section className="card space-y-3 p-4">
        <h2 className="font-display text-[20px] leading-none text-brown">Bookings</h2>
        {row.bookings.length === 0 && <p className={TEXT}>None coming up.</p>}
        {row.bookings.length > 0 && otherZone(b.timeZone) && <p className={HINT}>Times are {timeZoneName(b.timeZone)}.</p>}
        {row.bookings.length > 0 && (
          <ul className="space-y-3">
            {row.bookings.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block break-words text-[15px] font-black text-brown">{formatBookingWhen(k)}</span>
                  <span className={`block ${TEXT}`}>{k.dogName} · {k.serviceName}</span>
                </span>
                <span className={`shrink-0 ${k.status === 'requested' ? FLAG : 'text-[14px] font-black text-brown'}`}>{bookingStatus(k)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {b.status === 'live' && (
        <button
          type="button" disabled={busy} className="btn-secondary min-h-[48px] w-full disabled:opacity-50"
          onClick={() => { if (window.confirm(`Suspend ${b.name}? Waiting requests are cancelled and those owners are told.`)) act('suspend'); }}
        >
          Suspend
        </button>
      )}
      {b.status === 'suspended' && row.managerName && (
        <div className="space-y-2">
          <button type="button" disabled={busy || unsaved} onClick={() => act('restore')} className="btn-secondary min-h-[48px] w-full disabled:opacity-50">Bring back</button>
          {unsaved && <p role="status" className={HINT}>Save your changes first, then bring it back.</p>}
        </div>
      )}
    </div>
  );
}
