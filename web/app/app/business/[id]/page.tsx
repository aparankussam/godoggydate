'use client';
// web/app/app/business/[id]/page.tsx
// Booking with one business: what it is, your bookings with it, and the form.
// The dog is the caller's own, or one whose household they are in.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import SignInGate from '../../../../components/SignInGate';
import BookingRequest from '../../../../components/business/BookingRequest';
import { HoursList, PhoneLink } from '../../../../components/business/ListingBits';
import MyBookings from '../../../../components/business/MyBookings';
import { FormError } from '../../../../components/neighbarkhood/formParts';
import { onAuthStateChanged, type User } from '../../../../lib/auth';
import { bookingDogFor, watchBusiness } from '../../../../lib/business';
import { setPendingBusiness, takePendingBusiness } from '../../../../lib/businessPending';
import { reportPlace } from '../../../../lib/places';
import { getFirebase } from '../../../../shared/utils/firebase';
import type { Business } from '../../../../../shared/business';
import { PLACE_CATEGORIES } from '../../../../../shared/places';

const BUTTON = 'btn-secondary inline-flex min-h-[44px] items-center px-4 py-1.5 text-[15px]';

/** The place report Sniff Spots uses; a business with no spot yet goes to Support. */
function Report({ uid, spotId }: { uid: string; spotId: string | null }) {
  const [notice, setNotice] = useState<string | null>(null);
  if (!spotId) return <Link href="/support" className={BUTTON}>Report this business</Link>;
  return (
    <>
      <button
        type="button" className={BUTTON}
        onClick={() => void reportPlace(uid, spotId).then((ok) => setNotice(ok ? 'Report sent. Thanks, we review every report within 24 hours.' : 'That didn’t go through. Please check your connection and try again.'))}
      >
        Report this business
      </button>
      {notice && <p role="status" className="text-[15px] font-extrabold text-brown-mid">{notice}</p>}
    </>
  );
}

function About({ business: b }: { business: Business }) {
  return (
    <div className="card space-y-2 p-4">
      <p className="text-[12px] font-black uppercase tracking-wide text-brown-mid">{PLACE_CATEGORIES[b.category]?.label}</p>
      <h2 className="break-words font-display text-[26px] leading-tight text-brown">{b.name}</h2>
      {b.about && <p className="break-words text-[15px] font-bold text-brown">{b.about}</p>}
      <p className="break-words text-[14px] font-bold text-brown-mid">{[b.addressLine, b.city, b.state].filter(Boolean).join(', ')}</p>
      <PhoneLink phone={b.phone} className="inline-flex min-h-[44px] items-center text-[16px] font-black text-brown underline underline-offset-2" />
      <HoursList hours={b.hours} />
    </div>
  );
}

function Booking({ user, businessId }: { user: User; businessId: string }) {
  const router = useRouter();
  const [business, setBusiness] = useState<Business | null | undefined>(undefined);
  const [found, setDog] = useState<Awaited<ReturnType<typeof bookingDogFor>> | undefined>(undefined);
  const dog = found === 'not-shared' ? undefined : found;
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState(0);

  useEffect(() => watchBusiness(businessId, setBusiness, () => setFailed(true)), [businessId]);
  useEffect(() => {
    let stale = false;
    // ?dog= names which dog, for a household member with more than one (from a bookings list or an alert).
    bookingDogFor(user.uid, new URLSearchParams(window.location.search).get('dog'))
      .then((mine) => {
        if (stale) return;
        setDog(mine);
        if (mine) takePendingBusiness(); // they're here with a dog, so nothing is left to return them to
      })
      .catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [user.uid]);

  const live = business?.status === 'live' ? business : null;
  return (
    <>
      {failed && <FormError>Couldn’t load this page. Check your connection and reload.</FormError>}
      {found === 'not-shared' && <p className="card p-4 text-[15px] font-extrabold text-brown-mid">That dog isn’t shared with you any more.</p>}
      {!failed && (business === undefined || found === undefined) && <p role="status" className="py-6 text-center font-extrabold text-brown-mid">Loading…</p>}
      {business !== undefined && !live && <p className="card p-4 text-[15px] font-extrabold text-brown-mid">This business isn’t taking bookings right now.</p>}
      {live && <About business={live} />}
      {dog && <MyBookings dogId={dog.dogId} businessId={businessId} version={sent} />}
      {live && dog && <BookingRequest business={live} dog={dog} onSent={() => setSent((n) => n + 1)} />}
      {live && dog === null && (
        <div className="card space-y-3 p-4">
          <p className="text-[15px] font-black text-brown">Finish your dog’s profile, then you can book.</p>
          <button type="button" onClick={() => { setPendingBusiness(businessId); router.push('/app'); }} className="btn-primary min-h-[48px] w-full">Set up your dog’s profile</button>
        </div>
      )}
      {live && <Report uid={user.uid} spotId={live.spotId} />}
    </>
  );
}

export default function BookingPage() {
  const businessId = decodeURIComponent(useParams<{ id: string }>().id ?? '');
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  if (user === undefined) return <p role="status" className="py-24 text-center font-extrabold text-brown-mid">Loading…</p>;
  if (!user) return <SignInGate title="Sign in to book" />;
  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center gap-3 px-4">
        <Link href="/app/pack?view=spots" className="inline-flex min-h-[44px] items-center text-[15px] font-black text-brown underline underline-offset-2">← Sniff Spots</Link>
        <h1 className="font-display text-[26px] leading-none text-brown">Book</h1>
      </header>
      <div className="space-y-4 p-4 lg:mx-auto lg:max-w-2xl lg:px-8 lg:py-8">
        <Booking key={user.uid} user={user} businessId={businessId} />
      </div>
    </div>
  );
}
