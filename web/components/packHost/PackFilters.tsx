// web/components/packHost/PackFilters.tsx
// Filter chips for the Pack Day list. The matching rule lives in shared/packHostView.ts.

import Link from 'next/link';
import type { PackFilter } from '../../../shared/packHostView';

const CHIPS: { id: PackFilter; label: string }[] = [
  { id: 'weekend', label: 'This weekend' },
  { id: 'next-week', label: 'Next week' },
  { id: 'shy', label: 'Shy-dog friendly' },
];

export function FilterChips({ active, onPick }: { active: PackFilter | null; onPick: (f: PackFilter | null) => void }) {
  return (
    <div role="group" aria-label="Filter Pack Days" className="flex flex-wrap gap-2">
      {CHIPS.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={active === c.id}
          onClick={() => onPick(active === c.id ? null : c.id)}
          className={`min-h-[44px] rounded-full border-2 border-brown px-4 text-[14px] font-black ${active === c.id ? 'bg-brown text-cream' : 'bg-cream text-brown'}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

export function NoMatches({ canHost }: { canHost: boolean }) {
  return (
    <p className="text-[15px] font-extrabold text-brown-mid">
      Nothing matches that yet.{' '}
      {canHost && <Link href="/app/pack/new" className="font-black text-rose underline underline-offset-2">Host one</Link>}
    </p>
  );
}
