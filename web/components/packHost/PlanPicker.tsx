// web/components/packHost/PlanPicker.tsx
// Step 1: ready-made plans. Tapping one opens it in place to choose where to meet.

import { PACK_DAY_FORMATS, PACK_DAY_LIMITS } from '../../../shared/packDay';
import { relativeWhenLabel } from '../../../shared/packDayPlans';
import type { PackDayPlan } from '../../../shared/packDayPlans';
import PackDayScene from './PackDayScene';
import SpotField from './SpotField';
import type { PackDayFormat } from '../../../shared/packDay';

interface Props {
  dogName: string;
  dogPhoto: string | null;
  plans: PackDayPlan[];
  selectedId: string | null;
  placeName: string;
  suggestions: string[];
  now: Date;
  onSelect: (plan: PackDayPlan) => void;
  onPlace: (placeName: string) => void;
  onChange: () => void;
  onMakeOwn: () => void;
}

/** The host's photo for walks and small-dog socials; a drawn evening scene for the slow walk. */
export function PackDayPicture({ format, photo, className = '' }: { format: PackDayFormat; photo: string | null; className?: string }) {
  if (photo && format !== 'slow-walk') {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo} alt="" className={`block object-cover ${className}`} />;
  }
  return <PackDayScene format={format} className={className} />;
}

export default function PlanPicker({ dogName, dogPhoto, plans, selectedId, placeName, suggestions, now, onSelect, onPlace, onChange, onMakeOwn }: Props) {
  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-display text-[34px] leading-none text-brown">What should {dogName} host?</h2>
        <p className="mt-1.5 text-[15px] font-extrabold text-brown-mid">Tap a plan. You can change any part of it.</p>
      </div>

      {plans.map((plan) => {
        const open = plan.id === selectedId;
        const when = relativeWhenLabel(plan.localDate, plan.localTime, now);
        return (
          <div key={plan.id} className={`overflow-hidden rounded-[20px] bg-cream ${open ? 'border-[3px] border-brown shadow-[0_5px_0_rgba(42,31,74,0.3)]' : 'border-2 border-brown'}`}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onSelect(plan)}
              className="flex min-h-[44px] w-full items-center gap-3 p-2 text-left text-brown focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brown"
            >
              <PackDayPicture format={plan.format} photo={dogPhoto} className="h-[76px] w-[76px] flex-none rounded-[14px] border-2 border-brown" />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[22px] leading-[1.05]">{plan.name}</span>
                <span className="mt-0.5 block text-[13px] font-black">{when}</span>
                <span className="block text-[12px] font-extrabold text-brown-mid">{PACK_DAY_FORMATS[plan.format].label}</span>
              </span>
              <span aria-hidden="true" className={`flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full border-2 border-brown text-[14px] font-black ${open ? 'bg-primary' : 'bg-white'}`}>{open ? '✓' : ''}</span>
            </button>
            {open && (
              <div className="space-y-2.5 border-t-2 border-dashed border-brown px-3 pb-3.5 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border-2 border-brown bg-note px-2.5 py-1.5 text-[12px] font-black text-brown">{when}</span>
                  <span className="rounded-full border-2 border-brown bg-note px-2.5 py-1.5 text-[12px] font-black text-brown">
                    {PACK_DAY_LIMITS.defaultDurationMinutes} min · up to {PACK_DAY_LIMITS.defaultCapacity} dogs
                  </span>
                  <button type="button" onClick={onChange} className="min-h-[44px] px-2.5 text-[13px] font-black text-brown underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brown">Change</button>
                </div>
                <SpotField id="host-spot" label="Where should everyone meet?" value={placeName} suggestions={suggestions} onChange={onPlace} />
              </div>
            )}
          </div>
        );
      })}

      <button
        type="button"
        onClick={onMakeOwn}
        className="flex min-h-[44px] w-full items-center gap-3 rounded-[20px] border-2 border-dashed border-brown p-3 text-left text-brown focus:outline-none focus-visible:ring-2 focus-visible:ring-brown"
      >
        <span aria-hidden="true" className="flex h-[52px] w-[52px] flex-none items-center justify-center rounded-[14px] border-2 border-brown bg-cream text-[26px] font-black">+</span>
        <span>
          <span className="block font-display text-[22px] leading-none">Make my own</span>
          <span className="block text-[13px] font-extrabold text-brown-mid">Choose every detail yourself</span>
        </span>
      </button>
    </div>
  );
}
