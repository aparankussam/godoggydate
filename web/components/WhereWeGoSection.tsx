'use client';
// web/components/WhereWeGoSection.tsx
// "Add a spot" in Sniff Spots: tag the vet, groomer, daycare, trainer, park or other spot
// you use. One tap, no reviews or stars. A place you add shows
// to neighbors as a New spot, and with a count once 3+ owners use it; who goes
// where stays private (see lib/places.ts).

import { useState } from 'react';
import { placeErrorMessage, tagPlace } from '../lib/places';
import { CONTENT_FILTER_MESSAGE, checkContent } from '../../shared/contentFilter';
import { PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, PLACE_NAME_MAX, SITTER_NAME_HINT } from '../../shared/places';
import type { PlaceCategory } from '../../shared/places';
import { Icon } from './icons';
import { PLACE_ICONS } from '../../shared/placeIcons';

/** Shown wherever a place can be added or "We go here" tapped (tagPlace with shareNew). */
export function spotsSharingCopy(city?: string): string {
  return `Places you add show to neighbors${city ? ` in ${city}` : ''} as a New spot. Once 3 or more owners use one, others see how many. Who goes where stays private.`;
}

/** Asked before a tag is removed, here and from a Sniff Spots row. */
export function removeSpotQuestion(name: string): string {
  return `Remove ${name}? It stops counting toward this place.`;
}

export default function WhereWeGoSection({ city, onAdded }: {
  city?: string;
  onAdded: () => void;
}) {
  const [category, setCategory] = useState<PlaceCategory>('vet');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    if (!checkContent(trimmed).ok) { setError(CONTENT_FILTER_MESSAGE); return; }
    setBusy(true);
    setError(null);
    try {
      await tagPlace({ category, name: trimmed, shareNew: true });
      setName('');
      onAdded();
    } catch (err) {
      setError(placeErrorMessage(err, 'We couldn’t save that. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="where-we-go-h">
      <h3 id="where-we-go-h" className="font-display text-[22px] leading-none text-brown">Add a spot</h3>
      <p className="text-[15px] font-extrabold text-brown-mid">{spotsSharingCopy(city)}</p>
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Place category">
          {PLACE_CATEGORY_KEYS.map((key) => (
            <button
              key={key} type="button" onClick={() => setCategory(key)} aria-pressed={key === category}
              className={`min-h-[44px] rounded-full border-2 border-brown px-3 text-[13px] font-black text-brown ${key === category ? 'bg-brown text-paper' : 'bg-cream'}`}
            >
              <Icon name={PLACE_ICONS[key]} /> {PLACE_CATEGORIES[key].label}
            </button>
          ))}
        </div>
        {category === 'sitter' && <p className="text-[13px] font-extrabold text-brown-mid">{SITTER_NAME_HINT}</p>}
        <input
          value={name} onChange={(e) => setName(e.target.value)} maxLength={PLACE_NAME_MAX} aria-label="Place name"
          onKeyDown={(e) => { if (e.key === 'Enter') void add(); }}
          placeholder={category === 'park' ? 'Zilker Park' : category === 'sitter' ? 'Business name' : 'Name, e.g. Dr. Patel'}
          className="w-full rounded-xl border-2 border-brown bg-white px-3 py-2 text-[15px] font-bold text-brown"
        />
        {error && <p role="alert" className="rounded-xl border-2 border-brown bg-cream px-3 py-2 text-[15px] font-black text-brown">{error}</p>}
        <button type="button" onClick={() => void add()} disabled={busy || !name.trim()} className="btn-secondary min-h-[44px] px-5 py-2 disabled:opacity-50">
          {busy ? 'Saving…' : 'We go here'}
        </button>
      </div>
    </section>
  );
}
