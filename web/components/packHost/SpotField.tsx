// web/components/packHost/SpotField.tsx
// "Where should everyone meet?": the host's past spots as buttons, plus a field for a new one.

import { PACK_DAY_LIMITS } from '../../../shared/packDay';

interface Props {
  id: string;
  label: string;
  value: string;
  suggestions: string[];
  onChange: (placeName: string) => void;
  /** Suggestions as stacked cards (plan step) or small chips (ticket). */
  chips?: boolean;
}

export default function SpotField({ id, label, value, suggestions, onChange, chips }: Props) {
  return (
    <div>
      <label htmlFor={id} className="block text-[12px] font-black uppercase tracking-[0.12em] text-brown-mid">{label}</label>
      <div className={chips ? 'mt-2 flex flex-wrap gap-1.5' : 'mt-2 space-y-2'}>
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={value === s}
            onClick={() => onChange(s)}
            className={`min-h-[44px] border-2 border-brown text-left text-[14px] font-black focus:outline-none focus-visible:ring-2 focus-visible:ring-brown ${
              chips ? 'rounded-full px-3' : 'block w-full rounded-2xl px-3 py-2'
            } ${value === s ? 'bg-brown text-cream' : 'bg-white text-brown'}`}
          >
            {s}
            {!chips && <span className="block text-[12px] font-extrabold opacity-80">Where you hosted last time</span>}
          </button>
        ))}
      </div>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={PACK_DAY_LIMITS.maxPlaceLength}
        placeholder="Type a park or trail name"
        className="mt-2 min-h-[46px] w-full rounded-2xl border-2 border-brown bg-white px-3 text-[15px] font-extrabold text-brown focus:outline-none focus-visible:ring-2 focus-visible:ring-brown"
      />
      <p className="mt-1 text-[12px] font-extrabold text-brown-mid">Public spots only. Never your home.</p>
    </div>
  );
}
