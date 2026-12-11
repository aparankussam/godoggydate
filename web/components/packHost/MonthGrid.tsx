// web/components/packHost/MonthGrid.tsx
// "Other day": the next 30 days as weeks starting Sunday. Days outside the range are dimmed and disabled.

import { longDayLabel, monthGridDays } from '../../../shared/packDayPlans';

const WEEKDAY_LETTERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function MonthGrid({ now, value, onPick }: { now: Date; value: string | null; onPick: (localDate: string) => void }) {
  const days = monthGridDays(now);
  return (
    <div role="group" aria-label="Pick a day" className="mt-3">
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-black text-brown-mid" aria-hidden="true">
        {WEEKDAY_LETTERS.map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {days.map((d) => (
          <button
            key={d.localDate}
            type="button"
            disabled={!d.inRange}
            aria-pressed={value === d.localDate}
            aria-label={longDayLabel(d.localDate)}
            onClick={() => onPick(d.localDate)}
            className={`min-h-[44px] rounded-xl border-2 text-[15px] font-black focus:outline-none focus-visible:ring-2 focus-visible:ring-brown ${
              value === d.localDate ? 'border-brown bg-brown text-cream' : d.inRange ? 'border-brown bg-white text-brown' : 'border-transparent text-brown-mid opacity-40'
            }`}
          >
            {d.day}
          </button>
        ))}
      </div>
    </div>
  );
}
