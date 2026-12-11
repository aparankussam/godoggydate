// web/components/PackDayCard.tsx
// One Pack Day in a list: what it is, when, where, and how full it is.

import Link from 'next/link';
import { formatPackDayWhen, goingSummary, spotsLeft } from '../../shared/packDay';
import type { PackDay } from '../../shared/packDay';
import { FormatTag } from './PackDayFlyer';
import PackDayScene from './packHost/PackDayScene';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

interface Props {
  event: PackDay;
  /** The signed-in member is hosting or already signed up. */
  badge?: 'hosting' | 'going';
  /** Shows "Save a spot" when set (not for your own or full Pack Days). */
  onSave?: (event: PackDay) => void;
}

export default function PackDayCard({ event, badge, onSave }: Props) {
  const left = spotsLeft(event);
  const cancelled = event.status === 'cancelled';

  const going = event.attendeeUids.length;
  return (
    <div className="card overflow-hidden transition-shadow hover:shadow-lg motion-reduce:transition-none">
    <Link href={`/app/pack/${event.id}`} className="block">
      <div className="relative h-24">
        <PackDayScene format={event.format} className="h-full w-full" />
        <span className="absolute left-3 top-3 rounded-xl border-2 border-brown bg-cream px-2.5 py-1 text-center font-black leading-none text-brown">
          <span className="block text-[11px]">{MONTHS[Number(event.localDate.slice(5, 7)) - 1] ?? ''}</span>
          <span className="block text-[20px]">{Number(event.localDate.slice(8, 10)) || ''}</span>
        </span>
      </div>
      <div className="px-5 pb-4 pt-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <FormatTag format={event.format} official={event.official} />
          <h3 className={`mt-2 font-display text-[26px] leading-[1.05] break-words ${cancelled ? 'text-brown-mid line-through decoration-2' : 'text-brown'}`}>{event.title}</h3>
        </div>
        {cancelled ? (
          <span className="shrink-0 rounded-full border-2 border-brown bg-cream-dark px-2.5 py-1 text-[12px] font-black text-brown">Cancelled</span>
        ) : badge && (
          <span className="shrink-0 rounded-full border-2 border-brown bg-brown px-2.5 py-1 text-[12px] font-black text-cream">
            {badge === 'hosting' ? 'Hosting' : "You're going"}
          </span>
        )}
      </div>
      <p className="mt-3 text-[16px] font-black text-brown">{formatPackDayWhen(event)}</p>
      <p className="text-[15px] font-extrabold text-brown-mid break-words">
        {event.placeName} · {event.city}
      </p>
      {cancelled ? (
        <p className="mt-2 text-[14px] font-black text-brown">{goingSummary(event)}</p>
      ) : (
        <div className="mt-2.5 flex items-center gap-3">
          <ul aria-hidden="true" className="flex flex-wrap gap-1">
            {Array.from({ length: event.capacity }, (_, i) => (
              <li key={i} className={`h-3 w-3 rounded-full border-[1.5px] border-brown ${i < going ? 'bg-brown' : 'bg-cream'}`} />
            ))}
          </ul>
          <p className={`text-[14px] font-black ${left === 0 ? 'text-brown-mid' : 'text-brown'}`}>{goingSummary(event)}</p>
        </div>
      )}
      </div>
    </Link>
    {onSave && !cancelled && left > 0 && (
      <div className="px-5 pb-4">
        <button type="button" onClick={() => onSave(event)} className="btn-primary min-h-[44px] w-full py-2 text-[15px]">Save a spot</button>
      </div>
    )}
    </div>
  );
}
