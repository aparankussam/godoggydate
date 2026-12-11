// web/components/packHost/PackHostCard.tsx
// The top of the Pack tab: the big "Host a Pack Day" card and the pinned row for your next hosted one.

import Link from 'next/link';
import { goingSummary } from '../../../shared/packDay';
import type { PackDay } from '../../../shared/packDay';
import { relativeWhenLabel } from '../../../shared/packDayPlans';
import { Icon } from '../icons';

export function HostCard() {
  return (
    <Link href="/app/pack/new" className="card flex min-h-[88px] items-center gap-4 bg-brown px-5 py-4 text-cream">
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[28px] leading-none">Host a Pack Day</span>
        <span className="mt-1.5 block text-[14px] font-extrabold leading-snug">Pick a plan, pick a spot. About 30 seconds.</span>
      </span>
      <Icon name="chevron-right" size={24} />
    </Link>
  );
}

export function PinnedRow({ event, now }: { event: PackDay; now: Date }) {
  return (
    <Link href={`/app/pack/${event.id}`} className="flex min-h-[64px] items-center gap-3 rounded-2xl border-2 border-brown bg-cream px-4 py-3">
      <span className="shrink-0 rounded-full border-2 border-brown bg-brown px-2.5 py-1 text-[12px] font-black text-cream">Hosting</span>
      <span className="min-w-0 flex-1">
        <span className="block break-words font-display text-[20px] leading-tight text-brown">{event.title}</span>
        <span className="block text-[13px] font-extrabold text-brown-mid">
          {relativeWhenLabel(event.localDate, event.localTime, now)} · {goingSummary(event)}
        </span>
      </span>
      <Icon name="chevron-right" size={18} className="text-brown" />
    </Link>
  );
}
