'use client';
// web/app/business/manage/page.tsx
// The business's own page: status, notifications, and the Set up and Bookings tabs.

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AuthModal from '../../../components/AuthModal';
import BusinessBookings from '../../../components/business/BusinessBookings';
import BusinessGate from '../../../components/business/BusinessGate';
import BusinessSetup from '../../../components/business/BusinessSetup';
import NotificationsCard from '../../../components/business/NotificationsCard';
import { FormError } from '../../../components/neighbarkhood/formParts';
import { resubmitBusiness, watchMyBusiness } from '../../../lib/business';
import { placeErrorMessage } from '../../../lib/places';
import type { Business } from '../../../../shared/business';

function Status({ business, unsaved }: { business: Business; unsaved: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const line = 'text-[15px] font-black text-brown';
  const publicPath = `/b/${business.id}`;
  // Only drawn after the business has loaded, so there is always a window.
  const publicUrl = () => `${window.location.origin}${publicPath}`;

  async function again() {
    setBusy(true); setError(null);
    try { await resubmitBusiness(business.id); }
    catch (failure) { setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.')); }
    setBusy(false);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(publicUrl()); setCopied(true); setError(null); }
    catch { setError('Couldn’t copy. Select the link and copy it.'); }
  }

  return (
    <div className="card space-y-2 p-4">
      <h1 className="break-words font-display text-[24px] leading-tight text-brown">{business.name}</h1>
      {business.status === 'pending' && <p className={line}>Waiting for GoDoggyDate to review. You can finish setting up while you wait.</p>}
      {business.status === 'rejected' && (
        <>
          <p className={`${line} break-words`}>GoDoggyDate sent this back{business.rejectReason ? `: ${business.rejectReason}` : '. Check your details, then send it again.'}</p>
          <button type="button" disabled={busy || unsaved} onClick={() => void again()} className="btn-primary min-h-[48px] w-full disabled:opacity-50">Send again</button>
          {unsaved && <p role="status" className="text-[14px] font-extrabold text-brown-mid">Save your changes first, then send it again.</p>}
        </>
      )}
      {business.status === 'suspended' && (
        <p className={line}>Not listed right now. <Link href="/support" className="underline underline-offset-2">Contact GoDoggyDate</Link>.</p>
      )}
      {business.status === 'live' && (
        <>
          <p className={line}>You’re listed. Share your page:</p>
          <div className="flex flex-wrap items-center gap-2">
            {/* A new tab, so unsaved set-up edits aren't lost. */}
            <a href={publicPath} target="_blank" rel="noopener" className="inline-flex min-h-[44px] items-center break-all text-[15px] font-bold text-brown underline underline-offset-2">{publicUrl()}</a>
            <button type="button" onClick={() => void copy()} className="chip min-h-[44px] px-4">{copied ? 'Copied' : 'Copy'}</button>
          </div>
        </>
      )}
      <FormError>{error}</FormError>
    </div>
  );
}

function Manage({ uid }: { uid: string }) {
  const router = useRouter();
  const tab = useSearchParams().get('tab') === 'bookings' ? 'bookings' : 'setup';
  const [business, setBusiness] = useState<Business | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [newRequests, setNewRequests] = useState(0);
  useEffect(() => watchMyBusiness(uid, setBusiness, () => setFailed(true)), [uid]);
  useEffect(() => { if (business === null) router.replace('/business'); }, [business, router]);

  if (failed) return <FormError>Couldn’t load your business. Check your connection and reload.</FormError>;
  if (!business) return <p role="status" className="py-6 text-center text-[15px] font-extrabold text-brown-mid">Loading…</p>;
  const tabs = [['setup', 'Set up'], ['bookings', 'Bookings']] as const;
  return (
    <div className="space-y-5 pt-2">
      <Status business={business} unsaved={unsaved} />
      <NotificationsCard userId={uid} />
      <nav aria-label="Business sections" className="flex gap-2">
        {tabs.map(([key, label]) => (
          <Link
            key={key} href={`/business/manage?tab=${key}`} replace aria-current={tab === key ? 'page' : undefined}
            className={`chip min-h-[44px] flex-1 justify-center ${tab === key ? 'chip-active' : ''}`}
          >
            {key === 'bookings' && newRequests > 0 ? `${label} (${newRequests})` : label}
          </Link>
        ))}
      </nav>
      {tab === 'setup' && <BusinessSetup business={business} onUnsaved={setUnsaved} />}
      {/* Mounted on both tabs, so the tab can say how many requests are new. */}
      <div hidden={tab !== 'bookings'}><BusinessBookings business={business} onCount={setNewRequests} /></div>
    </div>
  );
}

export default function ManagePage() {
  const [signIn, setSignIn] = useState(false);
  return (
    <Suspense fallback={null}>
      <BusinessGate
        signedOut={
          <div className="card mt-4 flex flex-col items-center gap-4 px-6 py-8 text-center">
            <AuthModal forBusiness isOpen={signIn} onClose={() => setSignIn(false)} />
            <h1 className="font-display text-2xl text-brown">Sign in to manage your business</h1>
            <button type="button" onClick={() => setSignIn(true)} className="btn-primary px-8 py-3">Sign in</button>
          </div>
        }
      >
        {(user) => <Manage uid={user.uid} />}
      </BusinessGate>
    </Suspense>
  );
}
