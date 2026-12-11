// web/components/packHost/HostTicket.tsx
// "Make my own": one ticket with every choice on it. No date is chosen until the host taps one.

import { useState } from 'react';
import { PACK_DAY_FORMATS, PACK_DAY_FORMAT_KEYS, PACK_DAY_LIMITS, packDayStartTimes } from '../../../shared/packDay';
import { QUICK_START_TIMES, quickDays } from '../../../shared/packDayPlans';
import MonthGrid from './MonthGrid';
import SpotField from './SpotField';
import type { HostDraft } from '../../../shared/packHostDraft';

interface Props {
  draft: HostDraft;
  now: Date;
  suggestions: string[];
  onPatch: (patch: Partial<HostDraft>) => void;
}

const ALL_TIMES = packDayStartTimes();
const CAPACITIES = Array.from({ length: PACK_DAY_LIMITS.maxCapacity - PACK_DAY_LIMITS.minCapacity + 1 }, (_, i) => PACK_DAY_LIMITS.minCapacity + i);
const FORMAT_LABELS = { 'pack-walk': 'Pack walk', 'small-dog': 'Small dogs', 'slow-walk': 'Slow and calm' } as const;

const eyebrow = 'mb-2 block text-[12px] font-black uppercase tracking-[0.12em] text-brown-mid';
const pill = (on: boolean) => `${on ? 'bg-brown text-cream' : 'bg-white text-brown'} border-2 border-brown focus:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-1`;
const timeLabel = (value: string) => ALL_TIMES.find((t) => t.value === value)?.label.replace(':00', '') ?? value;

export default function HostTicket({ draft, now, suggestions, onPatch }: Props) {
  const days = quickDays(now);
  const [showGrid, setShowGrid] = useState(false);
  const [showOther, setShowOther] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const otherDay = draft.localDate !== null && !days.some((d) => d.localDate === draft.localDate);
  const otherTime = showOther || !QUICK_START_TIMES.includes(draft.localTime);
  const pickDay = (localDate: string) => { onPatch({ localDate }); setShowGrid(false); };

  return (
    <div className="rounded-[22px] border-2 border-brown bg-cream shadow-[0_5px_0_rgba(42,31,74,0.28)]">
      <fieldset className="p-3.5">
        <legend className={eyebrow}>What</legend>
        <div className="grid grid-cols-3 gap-2">
          {PACK_DAY_FORMAT_KEYS.map((key) => (
            <button key={key} type="button" aria-pressed={draft.format === key} title={PACK_DAY_FORMATS[key].blurb} onClick={() => onPatch({ format: key })} className={`min-h-[64px] rounded-[14px] px-1 text-[13px] font-black leading-tight ${pill(draft.format === key)}`}>
              {FORMAT_LABELS[key]}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] font-extrabold text-brown-mid">{PACK_DAY_FORMATS[draft.format].blurb}</p>
      </fieldset>

      <fieldset className="border-t-2 border-dashed border-brown p-3.5">
        <legend className={eyebrow}>When</legend>
        <div className="grid grid-cols-4 gap-2">
          {days.map((d) => {
            const on = draft.localDate === d.localDate;
            return (
              <button key={d.localDate} type="button" aria-pressed={on} aria-label={`${d.sub}, ${d.top} ${d.num}`} onClick={() => pickDay(d.localDate)} className={`flex min-h-[64px] flex-col items-center overflow-hidden rounded-[14px] pb-1.5 ${pill(on)}`}>
                <span className="self-stretch border-b-2 border-brown bg-primary py-0.5 text-[10px] font-black uppercase text-brown">{d.top}</span>
                <span className="font-display text-[24px] leading-[1.15]">{d.num}</span>
                <span className="text-[11px] font-extrabold">{d.sub}</span>
              </button>
            );
          })}
          <button type="button" aria-pressed={otherDay} aria-expanded={showGrid} onClick={() => setShowGrid((v) => !v)} className={`flex min-h-[64px] flex-col items-center justify-center rounded-[14px] ${pill(otherDay)}`}>
            <span className="font-display text-[24px] leading-none">{otherDay ? draft.localDate?.slice(8).replace(/^0/, '') : '+'}</span>
            <span className="text-[11px] font-extrabold">Other day</span>
          </button>
        </div>
        {showGrid && <MonthGrid now={now} value={draft.localDate} onPick={pickDay} />}

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {QUICK_START_TIMES.map((t) => (
            <button key={t} type="button" aria-pressed={draft.localTime === t && !showOther} onClick={() => { setShowOther(false); onPatch({ localTime: t }); }} className={`min-h-[44px] rounded-full px-3 text-[14px] font-black ${pill(draft.localTime === t && !showOther)}`}>
              {timeLabel(t)}
            </button>
          ))}
          <button type="button" aria-pressed={otherTime} onClick={() => setShowOther(true)} className={`min-h-[44px] rounded-full px-3 text-[14px] font-black ${pill(otherTime)}`}>Other</button>
        </div>
        {otherTime && (
          <div className="mt-2">
            <label htmlFor="host-time" className="sr-only">Start time</label>
            <select id="host-time" value={draft.localTime} onChange={(e) => onPatch({ localTime: e.target.value })} className="min-h-[44px] w-full rounded-xl border-2 border-brown bg-white px-3 text-[15px] font-extrabold text-brown">
              {ALL_TIMES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <p className="mt-1 text-[12px] font-extrabold text-brown-mid">Start times run 6:00 AM to 9:45 PM, when public parks are open.</p>
          </div>
        )}
      </fieldset>

      <div className="border-t-2 border-dashed border-brown p-3.5">
        <SpotField id="host-where" label="Where" value={draft.placeName} suggestions={suggestions} onChange={(placeName) => onPatch({ placeName })} chips />
      </div>

      <div className="border-t-2 border-dashed border-brown px-3.5 py-3">
        <div className="flex items-center justify-between">
          <span className="text-[14px] font-black text-brown">{draft.durationMinutes} min · up to {draft.capacity} dogs</span>
          <button type="button" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)} className="min-h-[44px] px-2 text-[13px] font-black text-brown underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brown">Change</button>
        </div>
        {showMore && (
          <div className="space-y-2">
            <div role="group" aria-label="How long" className="flex flex-wrap gap-1.5">
              {PACK_DAY_LIMITS.durationOptions.map((m) => (
                <button key={m} type="button" aria-pressed={draft.durationMinutes === m} onClick={() => onPatch({ durationMinutes: m })} className={`min-h-[44px] rounded-full px-3 text-[14px] font-black ${pill(draft.durationMinutes === m)}`}>{m} min</button>
              ))}
            </div>
            <div role="group" aria-label="Most dogs" className="flex flex-wrap gap-1.5">
              {CAPACITIES.map((n) => (
                <button key={n} type="button" aria-pressed={draft.capacity === n} aria-label={`${n} dogs`} onClick={() => onPatch({ capacity: n })} className={`min-h-[44px] min-w-[44px] rounded-full px-3 text-[14px] font-black ${pill(draft.capacity === n)}`}>{n}</button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-b-[20px] border-t-2 border-dashed border-brown bg-note px-3.5 py-3">
        <label htmlFor="host-title" className="block text-[11px] font-black uppercase tracking-[0.12em] text-brown-mid">Title, written for you · tap to edit</label>
        <input
          id="host-title"
          value={draft.title}
          maxLength={PACK_DAY_LIMITS.maxTitleLength}
          placeholder="Pick a day and your title appears"
          onChange={(e) => onPatch({ title: e.target.value, titleEdited: true })}
          // Left empty: go back to the title written for you.
          onBlur={() => { if (!draft.title.trim()) onPatch({ titleEdited: false }); }}
          className="mt-1 min-h-[44px] w-full rounded-lg bg-transparent font-display text-[22px] leading-[1.15] text-brown placeholder:font-body placeholder:text-[14px] placeholder:text-brown-mid focus:outline-none focus-visible:ring-2 focus-visible:ring-brown"
        />
      </div>
    </div>
  );
}
