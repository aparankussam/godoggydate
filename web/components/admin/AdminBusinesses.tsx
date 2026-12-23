'use client';
// web/components/admin/AdminBusinesses.tsx
// The founder's page (/admin): every business by status, and the one that is open
// (/admin?business=<id>, see ./AdminBusiness). The server decides who is a founder;
// anyone else signed in gets the not-found page.

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import NotFound from '../../app/not-found';
import SignInGate from '../SignInGate';
import BusinessGate from '../business/BusinessGate';
import { Icon } from '../icons';
import { FormError } from '../neighbarkhood/formParts';
import AdminBusiness, { BackToList, Flags, TEXT } from './AdminBusiness';
import { adminBusinessAction, adminBusinesses, type AdminAction, type AdminBusiness as Row, type AdminList } from '../../lib/business';
import { placeErrorMessage } from '../../lib/places';
import { absoluteUrl } from '../../lib/site';
import { lateRequests, type Business, type BusinessStatus } from '../../../shared/business';
import { PLACE_CATEGORIES } from '../../../shared/places';

/** The groups in order, and what an empty one says; one with nothing to say is left out. */
const GROUPS: { status: BusinessStatus; title: string; empty?: string }[] = [
  { status: 'pending', title: 'Waiting for you', empty: 'Nothing to review.' }, { status: 'live', title: 'Live', empty: 'No live businesses yet.' },
  { status: 'suspended', title: 'Suspended' }, { status: 'rejected', title: 'Sent back' },
];

function Listing({ row }: { row: Row }) {
  const b = row.business;
  const booked = row.bookings.filter((k) => k.status === 'confirmed').length;
  return (
    <li>
      <Link href={`/admin?business=${b.id}`} className="card flex items-center gap-3 p-4">
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="break-words font-display text-[20px] leading-tight text-brown">{b.name}</h3>
          <p className={TEXT}>{PLACE_CATEGORIES[b.category].label} · {b.city}, {b.state}</p>
          {b.status === 'rejected' && b.rejectReason && <p className={TEXT}>You said: {b.rejectReason}</p>}
          {booked > 0 && <p className={TEXT}>{booked} booking{booked === 1 ? '' : 's'} coming up</p>}
          <Flags row={row} />
        </div>
        <Icon name="chevron-right" size={24} className="shrink-0 text-brown" />
      </Link>
    </li>
  );
}

/** The founder does not add businesses: each signs itself up, so this is what they send one. */
function SignupLink() {
  const [copied, setCopied] = useState(false);

  async function copy() {
    const url = absoluteUrl('/business');
    try { await navigator.clipboard.writeText(url); setCopied(true); }
    catch { window.prompt('Copy this link:', url); }
  }

  return (
    <section className="space-y-3">
      <p className={TEXT}>Send a business your sign-up link.</p>
      <button type="button" onClick={() => void copy()} className="btn-secondary min-h-[48px] w-full">{copied ? 'Copied' : 'Copy sign-up link'}</button>
    </section>
  );
}

function Review() {
  const openId = useSearchParams().get('business');
  const [list, setList] = useState<AdminList | null>(null);
  const [notFounder, setNotFounder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const found = await adminBusinesses();
      if (mine === latest.current) setList(found);
    } catch (failure) {
      if (mine !== latest.current) return;
      if ((failure as { code?: string }).code === 'functions/permission-denied') setNotFounder(true);
      else setError(placeErrorMessage(failure, 'Couldn’t load the listings. Check your connection and try again.'));
    }
  }, []);
  const all = list ? Object.values(list).flat() : [];
  const open = all.find((o) => o.business.id === openId);
  const reviewing = open?.business.status === 'pending';
  useEffect(() => { setDone(null); setError(null); void load(); }, [openId, load]);
  useEffect(() => {
    // A tapped notification brings back the page that was already open, so it has to catch up. Not while a listing is
    // being reviewed: new text would slip in unnoticed. If it has changed, the server refuses the approval and says so.
    if (reviewing) return undefined;
    const again = () => { if (document.visibilityState === 'visible') { setError(null); void load(); } };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [load, reviewing]);

  if (notFounder) return <NotFound />;

  async function act(b: Business, action: AdminAction, reason?: string) {
    setBusy(true); setError(null); setDone(null);
    try {
      const { status, spotRemoved } = await adminBusinessAction(b.id, action, b.updatedAtMs, reason);
      const now = status === 'rejected' ? 'was sent back' : status === 'suspended' ? 'is suspended' : 'is live';
      setDone(`${b.name} ${now}.${spotRemoved ? ' Its place was taken down from Sniff Spots, so it has no Book button there.' : ''}`);
    } catch (failure) { setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.')); }
    await load();
    setBusy(false);
    window.scrollTo(0, 0);      // where the answer and the new status are
  }

  const lateBy = (row: Row) => lateRequests(row.bookings, Date.now()).hours;
  const sameAs = (b: Business) => all
    .filter((o) => o.business.id !== b.id && o.business.placeIds.some((id) => b.placeIds.includes(id)))
    .map((o) => `${o.business.name} (${o.business.status === 'pending' ? 'waiting' : o.business.status === 'rejected' ? 'sent back' : o.business.status})`).join(', ');

  return (
    <main className="mx-auto w-full max-w-xl space-y-6 px-4 pb-16 pt-6">
      {!openId && <h1 className="font-display text-3xl text-brown">Businesses</h1>}
      {done && <p role="status" className="card break-words px-4 py-3 text-[15px] font-bold text-brown">{done}</p>}
      <FormError>{error}</FormError>
      {!list && !error && <p role="status" className="py-6 text-center text-[15px] font-extrabold text-brown-mid">Loading…</p>}
      {!list && error && <button type="button" onClick={() => { setError(null); void load(); }} className="btn-secondary min-h-[48px] w-full">Try again</button>}
      {list && openId && !open && <div><BackToList /><p className={TEXT}>That business isn’t on the list any more.</p></div>}
      {open && <AdminBusiness key={openId} row={open} sameAs={sameAs(open.business)} busy={busy} act={(action, reason) => void act(open.business, action, reason)} reload={load} />}
      {list && !openId && GROUPS.map(({ status, title, empty }) => (list[status].length > 0 || empty) && (
        <section key={status} className="space-y-3">
          <h2 className="font-display text-[22px] leading-none text-brown">{title} ({list[status].length})</h2>
          {list[status].length === 0 && <p className={TEXT}>{empty}</p>}
          {/* Whoever has kept an owner waiting comes first; the rest stay as the server sorted them. */}
          <ul className="space-y-3">{[...list[status]].sort((a, b) => lateBy(b) - lateBy(a)).map((row) => <Listing key={row.business.id} row={row} />)}</ul>
        </section>
      ))}
      {list && !openId && <SignupLink />}
    </main>
  );
}

export default function AdminBusinesses() {
  return (
    <Suspense fallback={null}>
      <BusinessGate signedOut={<SignInGate title="Sign in to continue" />}>{(user) => <Review key={user.uid} />}</BusinessGate>
    </Suspense>
  );
}
