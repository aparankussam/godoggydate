// web/components/spots/PackDaysHere.tsx
// A park page's Pack Days: how many happened there, and the upcoming ones.

import Link from 'next/link';
import { formatPackDayWhen } from '../../../shared/packDay';
import type { PackDayPark } from '../../../shared/places';
import type { CityPackDay } from '../../lib/places';

export default function PackDaysHere({ park }: { park: PackDayPark<CityPackDay> | null }) {
  return (
    <div className="card space-y-2 p-5">
      <h3 className="font-display text-[20px] leading-none text-brown">Pack Days here</h3>
      <p className="text-[15px] font-bold text-brown">
        {park && park.held > 0 ? `${park.held} Pack Day${park.held === 1 ? '' : 's'} held here so far.` : 'No Pack Days held here yet.'}
      </p>
      {park?.upcoming.map((e) => (
        <Link key={e.id} href={`/app/pack/${e.id}`} className="block min-h-[44px] py-2 text-[15px] font-black text-brown underline underline-offset-2">
          {formatPackDayWhen(e)} · {e.title}
        </Link>
      ))}
      {park && park.upcoming.length === 0 && <p className="text-[13px] font-extrabold text-brown-mid">Nothing coming up. Host one from the Pack tab.</p>}
    </div>
  );
}
