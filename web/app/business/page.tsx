'use client';
// web/app/business/page.tsx
// What the business corner is for, then sign-in, sign-up, or on to /manage.

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthModal from '../../components/AuthModal';
import BusinessGate from '../../components/business/BusinessGate';
import BusinessSignup from '../../components/business/BusinessSignup';
import { FormError } from '../../components/neighbarkhood/formParts';
import { watchMyBusiness } from '../../lib/business';
import type { Business } from '../../../shared/business';

function SignedIn({ uid }: { uid: string }) {
  const router = useRouter();
  const [business, setBusiness] = useState<Business | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => watchMyBusiness(uid, setBusiness, () => setFailed(true)), [uid]);
  useEffect(() => { if (business) router.replace('/business/manage'); }, [business, router]);
  if (failed) return <FormError>Couldn’t load your business. Check your connection and reload.</FormError>;
  if (business === undefined || business) return <p role="status" className="py-6 text-center text-[15px] font-extrabold text-brown-mid">Loading…</p>;
  return <BusinessSignup />;
}

export default function BusinessPage() {
  const [signIn, setSignIn] = useState(false);
  return (
    <div className="space-y-6 pt-4">
      <section className="space-y-3">
        <h1 className="font-display text-3xl leading-tight text-brown">Take bookings on GoDoggyDate</h1>
        <p className="text-[16px] font-bold text-brown">List your services and hours. Dog owners nearby send you booking requests, and you confirm each one. No app to install.</p>
        <ul className="list-disc space-y-1 pl-5 text-[16px] font-bold text-brown">
          <li>Set up your services, team and opening hours.</li>
          <li>Each request reaches you as a notification on this phone or computer.</li>
          <li>Confirm it, suggest another time, or say no.</li>
        </ul>
        <p className="text-[14px] font-extrabold text-brown-mid">GoDoggyDate checks each listing before it goes live.</p>
      </section>
      <BusinessGate
        signedOut={
          <>
            <AuthModal forBusiness isOpen={signIn} onClose={() => setSignIn(false)} />
            <button type="button" onClick={() => setSignIn(true)} className="btn-primary min-h-[48px] w-full px-8">Sign in to add your business</button>
          </>
        }
      >
        {(user) => <SignedIn uid={user.uid} />}
      </BusinessGate>
    </div>
  );
}
