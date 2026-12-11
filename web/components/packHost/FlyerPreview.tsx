// web/components/packHost/FlyerPreview.tsx
// Step 2: the flyer neighbors will see, a Change on every line, then the rules and the tick.

import { PACK_DAY_FORMATS } from '../../../shared/packDay';
import { relativeWhenLabel } from '../../../shared/packDayPlans';
import { PackDayPicture } from './PlanPicker';
import { RulesSlip } from '../PackDayFlyer';
import type { HostDraft } from './hostDraft';

interface Props {
  draft: HostDraft;
  dogName: string;
  dogPhoto: string | null;
  city: string;
  now: Date;
  accepted: boolean;
  onAccept: (accepted: boolean) => void;
  onChangeTitle: () => void;
  onChangeWhen: () => void;
  onChangeWhere: () => void;
  onChangeCount: () => void;
}

function clock(totalMinutes: number): { h: number; m: number; ap: string } {
  const h24 = Math.floor(totalMinutes / 60) % 24;
  return { h: h24 % 12 === 0 ? 12 : h24 % 12, m: totalMinutes % 60, ap: h24 < 12 ? 'AM' : 'PM' };
}

/** "9:00 to 10:00 AM", or "11:30 AM to 12:30 PM" when the span crosses noon. */
function spanLabel(localTime: string, durationMinutes: number): string {
  const start = Number(localTime.slice(0, 2)) * 60 + Number(localTime.slice(3, 5));
  const a = clock(start);
  const b = clock(start + durationMinutes);
  const f = (c: typeof a) => `${c.h}:${String(c.m).padStart(2, '0')}`;
  return a.ap === b.ap ? `${f(a)} to ${f(b)} ${b.ap}` : `${f(a)} ${a.ap} to ${f(b)} ${b.ap}`;
}

function Row({ onChange, label, children, last }: { onChange: () => void; label: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 border-t-2 border-dashed border-brown px-3.5 py-2.5 ${last ? 'pb-3.5' : ''}`}>
      <div className="flex min-w-0 flex-1 items-center gap-2.5">{children}</div>
      <button type="button" onClick={onChange} aria-label={`Change ${label}`} className="min-h-[44px] flex-none px-2 text-[12px] font-black text-brown underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brown">Change</button>
    </div>
  );
}

export default function FlyerPreview({ draft, dogName, dogPhoto, city, now, accepted, onAccept, onChangeTitle, onChangeWhen, onChangeWhere, onChangeCount }: Props) {
  const format = PACK_DAY_FORMATS[draft.format];
  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-display text-[34px] leading-none text-brown">Here&apos;s your flyer</h2>
        <p className="mt-1 text-[14px] font-extrabold text-brown-mid">This is what neighbors will see. Tap Change on any line to edit it.</p>
      </div>

      <article aria-label="Flyer preview" className="overflow-hidden rounded-[22px] border-2 border-brown bg-cream shadow-[0_6px_0_rgba(42,31,74,0.28)]">
        <div className="relative h-[170px] border-b-2 border-brown">
          <PackDayPicture format={draft.format} photo={dogPhoto} className="h-full w-full" />
          <span className="absolute bottom-3 left-3 rounded-full border-2 border-brown bg-gold px-2.5 py-0.5 text-[12px] font-black text-brown">{format.label}</span>
        </div>
        <div className="flex items-center justify-between gap-2 px-3.5 py-3">
          <h3 className="min-w-0 break-words font-display text-[28px] leading-[1.05] text-brown">{draft.title}</h3>
          <button type="button" onClick={onChangeTitle} className="min-h-[44px] flex-none px-2 text-[12px] font-black text-brown underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brown">Change<span className="sr-only"> title</span></button>
        </div>
        <Row onChange={onChangeWhen} label="day and time">
          <span className="min-w-0">
            <span className="block text-[15px] font-black text-brown">{draft.localDate ? relativeWhenLabel(draft.localDate, draft.localTime, now).replace(/ · [^·]*$/, '') : ''}</span>
            <span className="block text-[13px] font-extrabold text-brown-mid">{spanLabel(draft.localTime, draft.durationMinutes)}</span>
          </span>
        </Row>
        <Row onChange={onChangeWhere} label="where">
          <span className="min-w-0">
            <span className="block break-words text-[15px] font-black text-brown">{draft.placeName}</span>
            {city && <span className="block text-[13px] font-extrabold text-brown-mid">{city}</span>}
          </span>
        </Row>
        <Row onChange={onChangeCount} label="dog count" last>
          <span className="text-[14px] font-black text-brown">{dogName} is hosting · {draft.capacity} spots open</span>
        </Row>
      </article>

      <div className="rounded-[18px] border-2 border-brown bg-cream p-3">
        <RulesSlip />
        <label className="mt-1 flex min-h-[44px] cursor-pointer items-start gap-2.5 py-2.5 text-[15px] font-black text-brown">
          <input type="checkbox" checked={accepted} onChange={(e) => onAccept(e.target.checked)} className="mt-0.5 h-6 w-6 flex-none accent-[#2A1F4A]" />
          <span>I&apos;ll follow these and remind my guests</span>
        </label>
      </div>
    </div>
  );
}
