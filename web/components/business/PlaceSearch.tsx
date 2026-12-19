'use client';
// web/components/business/PlaceSearch.tsx
// The Apple Maps business search box and result list, shared by "Suggest a vet"
// and business sign-up. It hands back the pick and its title; the caller decides
// what to do with them. Nothing from Apple is stored here.

import { useEffect, useRef, useState } from 'react';
import { FormError, INPUT, LABEL } from '../neighbarkhood/formParts';
import SpotMap from '../spots/SpotMap';
import { loadMapKit } from '../../lib/mapkit';
import { pickSuggestion, searchBusinesses, type SpotPick, type Suggestion } from '../../lib/spots';

// Local testing without a MapKit token: the emulator's fake Apple matches a typed
// name (firebase/functions/src/emulatorApple.ts). Stripped from real builds.
const EMULATOR = process.env.NEXT_PUBLIC_USE_EMULATORS === '1';

export default function PlaceSearch({ near, onPick, label = 'Business name', placeholder = 'Search for a business', byNameButton = 'Suggest' }: {
  near?: { lat: number; lng: number };
  /** Runs while the box is busy; the caller shows its own errors. Return false when the pick was not taken: the typed text stays. */
  onPick: (pick: SpotPick, title: string) => void | boolean | Promise<void | boolean>;
  label?: string;
  placeholder?: string;
  /** The emulator-only by-name button. */
  byNameButton?: string;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [results, setResults] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  useEffect(() => { void loadMapKit().then((kit) => setAvailable(!!kit)); }, []);

  useEffect(() => {
    const typed = text.trim();
    if (!available || typed.length < 2) { setResults([]); return undefined; }
    let active = true;
    const timer = setTimeout(() => {
      searchBusinesses(typed, near)
        .then((found) => { if (active) { setResults(found); setError(null); } })
        .catch(() => { if (active) setError('Apple Maps isn’t answering right now. Try again in a little while.'); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
    // `near` is a new object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, available]);

  async function pick(getPick: () => Promise<[SpotPick, string] | null>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const picked = await getPick();
      if (picked) { if ((await onPick(picked[0], picked[1])) !== false) setText(''); }
      else setError('Apple Maps couldn’t open that listing. Try again.');
    } catch {
      setError('Apple Maps couldn’t open that listing. Try again.');
    }
    busyRef.current = false;
    setBusy(false);
  }

  const byName = available === false && EMULATOR;
  return (
    <div className="space-y-2">
      {available === null && <p role="status" className="text-[14px] font-extrabold text-brown-mid">Loading Apple Maps…</p>}
      {available === false && !EMULATOR && (
        <p role="note" className="text-[15px] font-extrabold text-brown">Map unavailable, so a business can’t be picked here right now. Try again later.</p>
      )}
      {(available || byName) && (
        <>
          <label className={LABEL} htmlFor="spot-search">{byName ? 'Emulator test only: a fake business name' : label}</label>
          <input
            id="spot-search" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoComplete="off"
            placeholder={placeholder} className={`${INPUT} min-h-[44px]`}
          />
        </>
      )}
      {byName && (
        <button
          type="button" disabled={busy || !text.trim()} className="chip min-h-[44px] px-4 disabled:opacity-50"
          onClick={() => void pick(async () => [{ query: { name: text.trim(), address: '', lat: 0, lng: 0 } }, text.trim()])}
        >
          {byNameButton}
        </button>
      )}
      {results.length > 0 && (
        <>
          <SpotMap points={results.flatMap((r) => (r.at ? [{ ...r.at, title: r.title }] : []))} />
          <ul className="space-y-1.5">
            {results.map((r, i) => (
              <li key={`${r.title}-${i}`}>
                <button
                  type="button" disabled={busy} className="min-h-[44px] w-full rounded-xl border-2 border-brown bg-cream px-3 py-2 text-left disabled:opacity-50"
                  onClick={() => void pick(async () => { const p = await pickSuggestion(r); return p ? [p, r.title] : null; })}
                >
                  <span className="block break-words text-[15px] font-black text-brown">{r.title}</span>
                  <span className="block break-words text-[13px] font-bold text-brown-mid">{r.subtitle}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {busy && <p role="status" className="text-[14px] font-extrabold text-brown-mid">Checking with Apple Maps…</p>}
      <FormError>{error}</FormError>
    </div>
  );
}
