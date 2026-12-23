'use client';
// web/components/DogBookings.tsx
// A dog's upcoming bookings with any business, above its reminders. Shows nothing
// when there are none; a confirmed one also appears in the reminders as usual.
// One the business turned down or called off says so here until its time passes.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { dogBookings, otherZone, type DogBooking } from '../lib/business';
import { formatBookingWhen } from '../../shared/business';

const STATUS: Record<DogBooking['status'], string> = {
  requested: 'Waiting', proposed: 'New time', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled', expired: 'No answer',
};

export default function DogBookings({ dogId }: { dogId: string }) {
  const [bookings, setBookings] = useState<DogBooking[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    const load = () => {
      dogBookings(dogId)
        .then((r) => { if (!stale) { setBookings(r.bookings); setFailed(false); } })
        .catch(() => { if (!stale) setFailed(true); });
    };
    load();
    window.addEventListener('focus', load);
    return () => { stale = true; window.removeEventListener('focus', load); };
  }, [dogId]);

  // Declined, cancelled and unanswered ones stay until their time; the owner already knows about one they cancelled.
  const upcoming = (bookings ?? []).filter((b) => b.cancelledBy !== 'owner' && b.startsAtMs > Date.now());
  if (failed && !bookings) return <p role="alert" className="card rounded-[1.8rem] px-4 py-3 text-sm font-bold text-brown">Couldn’t load bookings. Check your connection and reload.</p>;
  if (upcoming.length === 0) return null;
  return (
    <section aria-label="Bookings" className="card overflow-hidden rounded-[1.8rem]">
      <div className="border-b border-border px-4 py-3">
        <p className="text-sm font-bold text-brown">Bookings</p>
        {failed && <p role="alert" className="text-xs font-bold text-brown">Couldn’t refresh. Reload to try again.</p>}
        {upcoming.some((b) => otherZone(b.timeZone)) && <p className="text-xs text-brown-mid">Times are each business’s local time.</p>}
      </div>
      <ul className="divide-y divide-border">
        {upcoming.map((b) => (
          <li key={b.id}>
            <Link href={`/app/business/${b.businessId}?dog=${encodeURIComponent(dogId)}`} className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-2 text-brown">
              <span className="min-w-0">
                <span className="block break-words text-sm font-bold">{b.serviceName} · {b.businessName}</span>
                <span className="block text-xs text-brown-mid">{formatBookingWhen(b)}</span>
              </span>
              <span className="flex-none rounded-full border-2 border-brown bg-note px-2 py-0.5 text-xs font-bold">{STATUS[b.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
