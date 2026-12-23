// web/components/business/ListingBits.tsx
// A business's phone link and opening hours, shared by the booking screen and
// the public page. No 'use client', so a server page can render them too.

import type { ReactNode } from 'react';
import { formatClock } from '../../../shared/business';
import type { WeekHours } from '../../../shared/business';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function PhoneLink({ phone, className, children = phone }: { phone: string; className?: string; children?: ReactNode }) {
  return <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className={className}>{children}</a>;
}

/** Days with no times set read "Closed"; a week with none at all says the hours aren't listed. */
export function HoursList({ hours }: { hours: WeekHours }) {
  if (!hours.some(Boolean)) return <p className="text-[15px] font-bold text-brown-mid">Hours aren’t listed yet.</p>;
  return (
    <ul className="space-y-0.5 text-[14px] font-bold text-brown">
      {DAYS.map((day, i) => {
        const d = hours[i];
        return (
          <li key={day} className="flex justify-between gap-3">
            <span>{day}</span>
            <span className="text-right">{d ? `${formatClock(d.open)} – ${formatClock(d.close)}` : 'Closed'}</span>
          </li>
        );
      })}
    </ul>
  );
}
