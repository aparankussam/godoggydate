'use client';
// web/components/admin/AdminBusinesses.tsx
// The founder's page (/admin): listings waiting for review, live and suspended
// ones, and requests that have waited a day. The server decides who is a founder;
// anyone else signed in gets the not-found page.

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import NotFound from '../../app/not-found';
import SignInGate from '../SignInGate';
import BusinessGate from '../business/BusinessGate';
import { FormError, INPUT, LABEL } from '../neighbarkhood/formParts';
import { adminBusinessAction, adminBusinesses, type AdminAction, type AdminBusiness, type AdminList } from '../../lib/business';
import { placeErrorMessage } from '../../lib/places';
import { BUSINESS_TEXT, formatBookingWhen, formatClock, formatFromPrice, timeZoneName, type Business } from '../../../shared/business';
import { PLACE_CATEGORIES } from '../../../shared/places';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TEXT = 'break-words text-[15px] font-bold text-brown';
const BUTTON = 'min-h-[48px] flex-1 disabled:opacity-50';
const FAILED = 'That didn’t go through. Check your connection and try again.';

const servicesLine = (b: Business) => b.services.filter((s) => s.active)
  .map((s) => [s.name, `${s.minutes} min`, formatFromPrice(s.priceFromCents), s.bookable ? 'Book' : 'Call us'].filter(Boolean).join(', '))
  .join('; ') || 'none yet';
const hoursLine = (b: Business) => b.hours.map((d, i) => d && `${DAYS[i]} ${formatClock(d.open)}–${formatClock(d.close)}`).filter(Boolean).join('; ') || 'none yet';

function Phone({ number }: { number: string }) {
  return <a href={`tel:${number.replace(/[^\d+]/g, '')}`} className={`${TEXT} inline-flex min-h-[44px] items-center underline underline-offset-2`}>{number}</a>;
}

/** One listing: what the business typed and who signed up. `full` adds everything an approval rests on. */
function Listing({ row, full, sameAs, children }: { row: AdminBusiness; full?: boolean; sameAs?: string; children: ReactNode }) {
  const b = row.business;
  return (
    <li className="card space-y-2 p-4">
      <h3 className="break-words font-display text-[20px] leading-tight text-brown">{b.name}</h3>
      <p className={TEXT}>{PLACE_CATEGORIES[b.category].label} · {b.city}, {b.state} · {timeZoneName(b.timeZone)}</p>
      <Phone number={b.phone} />
      {full && (
        <>
          {b.addressLine && <p className={TEXT}>{b.addressLine}</p>}
          {b.about && <p className={TEXT}>{b.about}</p>}
          <p className={TEXT}>Services: {servicesLine(b)}</p>
          <p className={TEXT}>Hours: {hoursLine(b)}</p>
          {b.team.length > 0 && <p className={TEXT}>Team: {b.team.filter((m) => m.active).map((m) => m.name).join(', ')}</p>}
        </>
      )}
      <p className={TEXT}>Signed up by {row.managerName || 'unknown'}{row.managerRole && ` (${row.managerRole})`} · {row.managerEmail ?? 'no email'}</p>
      <p className={TEXT}>{row.notificationsOn ? 'Notifications on' : 'Notifications off on their devices'}</p>
      {sameAs && <p className="break-words text-[15px] font-black text-brown">Same Apple place as {sameAs}</p>}
      {children}
    </li>
  );
}

function Decide({ id, busy, act }: { id: string; busy: boolean; act: (action: AdminAction, reason?: string) => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  if (!rejecting) {
    return (
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => act('approve')} className={`btn-primary ${BUTTON}`}>Approve</button>
        <button type="button" disabled={busy} onClick={() => setRejecting(true)} className={`btn-secondary ${BUTTON}`}>Reject</button>
      </div>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); act('reject', reason.trim() || undefined); }} className="space-y-2">
      <label className={LABEL} htmlFor={`why-${id}`}>Why? The business sees this (optional)</label>
      <textarea id={`why-${id}`} rows={3} autoFocus maxLength={BUSINESS_TEXT.message} value={reason} onChange={(e) => setReason(e.target.value)} className={INPUT} />
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`btn-primary ${BUTTON}`}>Send back</button>
        <button type="button" disabled={busy} onClick={() => setRejecting(false)} className={`btn-secondary ${BUTTON}`}>Cancel</button>
      </div>
    </form>
  );
}

function Section({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-[22px] leading-none text-brown">{title}</h2>
      {children.length ? <ul className="space-y-3">{children}</ul> : <p className={TEXT}>{empty}</p>}
    </section>
  );
}

function Review() {
  const [list, setList] = useState<AdminList | null>(null);
  const [notFounder, setNotFounder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ name: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => adminBusinesses().then(setList, (failure) => {
    if ((failure as { code?: string }).code === 'functions/permission-denied') setNotFounder(true);
    else setError(placeErrorMessage(failure, 'Couldn’t load the listings. Check your connection and try again.'));
  }), []);
  useEffect(() => { void load(); }, [load]);

  if (notFounder) return <NotFound />;

  async function act(b: Business, action: AdminAction, reason?: string) {
    setBusy(true); setError(null); setDone(null);
    try {
      const result = await adminBusinessAction(b.id, action, b.updatedAtMs, reason);
      const text = result.status === 'rejected' ? 'Sent back.' : result.status === 'suspended' ? 'Suspended.'
        : result.spotRemoved ? 'Live, but this place was taken down from Sniff Spots, so it has no Book button there.' : 'Live.';
      setDone({ name: b.name, text });
    } catch (failure) { setError(placeErrorMessage(failure, FAILED)); }
    await load();
    setBusy(false);
  }

  const all = list ? [...list.pending, ...list.live, ...list.suspended] : [];
  const sameAs = (b: Business) => all
    .filter((o) => o.business.id !== b.id && o.business.placeIds.some((id) => b.placeIds.includes(id)))
    .map((o) => `${o.business.name} (${o.business.status === 'pending' ? 'waiting' : o.business.status})`).join(', ');
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const elsewhere = (businessId: string) => {
    const zone = all.find((o) => o.business.id === businessId)?.business.timeZone;
    return zone && zone !== here ? ` (${zone} time)` : '';
  };

  return (
    <main className="mx-auto w-full max-w-xl space-y-6 px-4 pb-16 pt-6">
      <h1 className="font-display text-3xl text-brown">Business review</h1>
      <div className="sticky top-2 z-10 space-y-2">
        {done && <p role="status" className="card px-4 py-3 text-[15px] font-bold text-brown"><strong className="font-black">{done.name}</strong> {done.text}</p>}
        <FormError>{error}</FormError>
      </div>
      {!list && !error && <p role="status" className="py-6 text-center text-[15px] font-extrabold text-brown-mid">Loading…</p>}
      {!list && error && <button type="button" onClick={() => { setError(null); void load(); }} className="btn-secondary min-h-[48px] w-full">Try again</button>}
      {list && (
        <>
          <Section title={`Waiting for review (${list.pending.length})`} empty="Nothing to review.">
            {list.pending.map((row) => (
              <Listing key={row.business.id} row={row} full sameAs={sameAs(row.business)}>
                <Decide id={row.business.id} busy={busy} act={(action, reason) => void act(row.business, action, reason)} />
              </Listing>
            ))}
          </Section>
          <Section title={`Waiting more than 24 hours (${list.waiting.length})`} empty="No request has waited that long.">
            {list.waiting.map((w) => (
              <li key={w.bookingId} className="card space-y-1 p-4">
                <h3 className="break-words font-display text-[20px] leading-tight text-brown">{w.businessName}</h3>
                <p className={TEXT}>{w.dogName} · {w.serviceName} · {formatBookingWhen(w)}{elsewhere(w.businessId)}</p>
                <Phone number={w.businessPhone} />
              </li>
            ))}
          </Section>
          <Section title={`Live (${list.live.length})`} empty="No live businesses yet.">
            {list.live.map((row) => (
              <Listing key={row.business.id} row={row}>
                <button
                  type="button" disabled={busy} className="btn-secondary min-h-[48px] w-full disabled:opacity-50"
                  onClick={() => { if (window.confirm(`Suspend ${row.business.name}? Waiting requests are cancelled and those owners are told.`)) void act(row.business, 'suspend'); }}
                >
                  Suspend
                </button>
              </Listing>
            ))}
          </Section>
          <Section title={`Suspended (${list.suspended.length})`} empty="None.">
            {list.suspended.map((row) => (
              <Listing key={row.business.id} row={row}>
                <button type="button" disabled={busy} onClick={() => void act(row.business, 'restore')} className="btn-secondary min-h-[48px] w-full disabled:opacity-50">Bring back</button>
              </Listing>
            ))}
          </Section>
        </>
      )}
    </main>
  );
}

export default function AdminBusinesses() {
  return <BusinessGate signedOut={<SignInGate title="Sign in to continue" />}>{(user) => <Review key={user.uid} />}</BusinessGate>;
}
