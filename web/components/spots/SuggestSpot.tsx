'use client';
// web/components/spots/SuggestSpot.tsx
// "Suggest a vet": type a name, pick an Apple Maps listing. A business already
// there opens the vote pop-up instead. Free text can't be saved.
// Mirrors mobile/components/spots/SuggestSpot.tsx.

import { useEffect, useRef, useState } from 'react';
import { FormError, INPUT, LABEL } from '../neighbarkhood/formParts';
import SpotMap from './SpotMap';
import VoteSheet from './VoteSheet';
import { loadMapKit } from '../../lib/mapkit';
import { pickSuggestion, searchBusinesses, suggestSpot, type SpotPick, type Suggestion } from '../../lib/spots';
import { placeErrorMessage } from '../../lib/places';
import { duplicateLine } from '../../../shared/spots';
import { PLACE_CATEGORIES, SITTER_NAME_HINT, type PlaceCategory } from '../../../shared/places';

// Local testing without a MapKit token: the emulator's fake Apple matches a typed
// name (firebase/functions/src/emulatorApple.ts). Stripped from real builds.
const EMULATOR = process.env.NEXT_PUBLIC_USE_EMULATORS === '1';

export default function SuggestSpot({ uid, category, near }: { uid: string; category: PlaceCategory; near?: { lat: number; lng: number } }) {
  const noun = PLACE_CATEGORIES[category].noun;
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [results, setResults] = useState<Suggestion[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vote, setVote] = useState<{ spotId: string; exists: boolean } | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (open) void loadMapKit().then((kit) => setAvailable(!!kit));
  }, [open]);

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

  async function suggest(getPick: () => Promise<SpotPick | null>) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const pick = await getPick();
      if (pick) {
        setVote(await suggestSpot(category, pick));
        setOpen(false);
        setText('');
      } else {
        setError('Apple Maps couldn’t open that listing. Try again.');
      }
    } catch (failure) {
      setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.'));
    }
    savingRef.current = false;
    setSaving(false);
  }

  const byName = available === false && EMULATOR;
  return (
    <div className="space-y-2">
      <button type="button" aria-expanded={open} onClick={() => { setOpen((o) => !o); setError(null); }} className="btn-primary min-h-[48px] w-full">Suggest a {noun}</button>
      {open && (
        <div className="card space-y-2 p-4">
          {category === 'sitter' && <p className="text-[14px] font-extrabold text-brown-mid">{SITTER_NAME_HINT}</p>}
          {available === null && <p role="status" className="text-[14px] font-extrabold text-brown-mid">Loading Apple Maps…</p>}
          {available === false && !EMULATOR && (
            <p role="note" className="text-[15px] font-extrabold text-brown">Map unavailable, so a business can’t be picked here right now. Try again later.</p>
          )}
          {(available || byName) && (
            <>
              <label className={LABEL} htmlFor="spot-search">{byName ? 'Emulator test only: a fake business name' : 'Business name'}</label>
              <input
                id="spot-search" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoComplete="off"
                placeholder={`Search for a ${noun}`} className={`${INPUT} min-h-[44px]`}
              />
            </>
          )}
          {byName && (
            <button
              type="button" disabled={saving || !text.trim()} className="chip min-h-[44px] px-4 disabled:opacity-50"
              onClick={() => void suggest(async () => ({ query: { name: text.trim(), address: '', lat: 0, lng: 0 } }))}
            >
              Suggest
            </button>
          )}
          {results.length > 0 && (
            <>
              <SpotMap points={results.flatMap((r) => (r.at ? [{ ...r.at, title: r.title }] : []))} />
              <ul className="space-y-1.5">
                {results.map((r, i) => (
                  <li key={`${r.title}-${i}`}>
                    <button type="button" disabled={saving} onClick={() => void suggest(() => pickSuggestion(r))} className="min-h-[44px] w-full rounded-xl border-2 border-brown bg-cream px-3 py-2 text-left disabled:opacity-50">
                      <span className="block break-words text-[15px] font-black text-brown">{r.title}</span>
                      <span className="block break-words text-[13px] font-bold text-brown-mid">{r.subtitle}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {saving && <p role="status" className="text-[14px] font-extrabold text-brown-mid">Checking with Apple Maps…</p>}
          <FormError>{error}</FormError>
        </div>
      )}
      {vote && (
        <VoteSheet uid={uid} spotId={vote.spotId} title={vote.exists ? duplicateLine(category) : 'Added. Wag or growl?'} onClose={() => setVote(null)} />
      )}
    </div>
  );
}
