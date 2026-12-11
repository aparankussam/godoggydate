// web/components/packHost/FlyerPreview.tsx
// Step 2: the flyer neighbors will see, a Change on every line, then the rules and the tick.

import { PACK_DAY_FORMATS, PACK_DAY_LIMITS } from '../../../shared/packDay';
import { relativeWhenLabel } from '../../../shared/packDayPlans';
import { PackDayPicture } from './PlanPicker';
import { RulesSlip } from '../PackDayFlyer';
import { spanLabel } from '../../../shared/packHostDraft';
import type { HostDraft } from '../../../shared/packHostDraft';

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
  onNote: (note: string) => void;
}

function Row({ onChange, label, children, last }: { onChange: () => void; label: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 border-t-2 border-dashed border-brown px-3.5 py-2.5 ${last ? 'pb-3.5' : ''}`}>
      <div className="flex min-w-0 flex-1 items-center gap-2.5">{children}</div>
      <button type="button" onClick={onChange} aria-label={`Change ${label}`} className="min-h-[44px] flex-none px-2 text-[12px] font-black text-brown underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brown">Change</button>
    </div>
  );
}

export default function FlyerPreview({ draft, dogName, dogPhoto, city, now, accepted, onAccept, onChangeTitle, onChangeWhen, onChangeWhere, onChangeCount, onNote }: Props) {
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

      <div>
        <label htmlFor="host-note" className="mb-1 block text-[14px] font-black text-brown">
          Note for guests <span className="font-extrabold text-brown-mid">(optional)</span>
        </label>
        <textarea
          id="host-note"
          rows={3}
          value={draft.note}
          onChange={(e) => onNote(e.target.value)}
          maxLength={PACK_DAY_LIMITS.maxNoteLength}
          placeholder="Where to park, which gate, bring water…"
          className="w-full rounded-2xl border-2 border-brown bg-white px-3 py-2.5 text-[16px] font-bold text-brown placeholder:text-brown-mid focus:outline-none focus-visible:ring-2 focus-visible:ring-brown"
        />
        <p className="mt-1 text-[13px] font-extrabold text-brown-mid">
          No links or phone numbers. Members who match after you meet can message each other in the app.
        </p>
      </div>

      <div className="rounded-[18px] border-2 border-brown bg-cream p-3">
        <RulesSlip />
        <label className="mt-1 flex min-h-[44px] cursor-pointer items-start gap-2.5 py-2.5 text-[15px] font-black text-brown">
          <input type="checkbox" checked={accepted} onChange={(e) => onAccept(e.target.checked)} className="mt-0.5 h-6 w-6 flex-none accent-[#2A1F4A]" />
          <span>I&apos;ll follow these and remind my guests</span>
        </label>
        <p className="mt-2 text-[13px] font-extrabold text-brown-mid">
          GoDoggyDate doesn&apos;t verify dogs or owners, and the host isn&apos;t responsible for other people&apos;s dogs.
        </p>
      </div>
    </div>
  );
}
