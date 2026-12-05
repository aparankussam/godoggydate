'use client';
// web/components/neighbarkhood/SpotsView.tsx
// The signed-in Sniff Spots view of the Pack tab: type tiles, the ranked
// businesses in the member's city (a type has a locked Apple map with numbered
// pins; All has none) and suggesting one; howls are on each place's page.
// Mirrors mobile/components/neighbarkhood/SpotsView.tsx.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from '../icons';
import { CREAM, INK, PLACE_COLORS, PlaceArt } from './TileArt';
import SpotMap from '../spots/SpotMap';
import SpotCard from '../spots/SpotPoll';
import SuggestSpot from '../spots/SuggestSpot';
import { useSpotDetails, useWatch, useBlocked } from '../spots/hooks';
import { watchCitySpots } from '../../lib/spots';
import { placeErrorMessage } from '../../lib/places';
import { SPOT_TOP, type Spot } from '../../../shared/spots';
import { placeCityKey, PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, type PlaceCategory } from '../../../shared/places';

interface Props { uid: string; city: string | undefined; state: string | undefined; lat?: number; lng?: number }

const NOTE = 'text-[15px] font-extrabold text-brown-mid';
// No tile for 'other': those spots still show under All.
const TILES = [null, ...PLACE_CATEGORY_KEYS.filter((key) => key !== 'other')];

export default function SpotsView({ uid, city, state, lat, lng }: Props) {
  const [category, setCategory] = useState<PlaceCategory | null>(null); // null: All
  if (!city || !state) {
    return (
      <div className="card space-y-3 p-4">
        <p className={NOTE}>Add your city and state to your dog’s profile to see places near you.</p>
        <Link href="/app/profile" className="btn-secondary inline-flex min-h-[44px] items-center">Go to my dog’s profile</Link>
      </div>
    );
  }
  const near = typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : undefined;
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Place category" className="mx-auto grid w-full max-w-md grid-cols-4 gap-2">
        {TILES.map((key) => {
          const selected = category === key;
          const color = selected ? CREAM : INK;
          return (
            <button
              key={key ?? 'all'} type="button" aria-pressed={selected} onClick={() => setCategory(key)}
              className="flex aspect-square min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-brown p-1"
              style={{ backgroundColor: selected ? INK : key ? PLACE_COLORS[key] : CREAM, color }}
            >
              {key ? <PlaceArt category={key} color={color} /> : <span aria-hidden="true" className="flex h-8 items-center"><Icon name="view-grid" size={28} /></span>}
              <span className="max-w-full break-words text-center text-[12px] font-black leading-tight">{key ? PLACE_CATEGORIES[key].label : 'All'}</span>
            </button>
          );
        })}
      </div>
      <Poll key={category ?? 'all'} uid={uid} city={city} cityKey={placeCityKey(city, state)} category={category} near={near} />
    </div>
  );
}

/** Each type's ranked businesses, once every type has been read. */
function watchTypes(types: PlaceCategory[], cityKey: string, next: (rows: Spot[][]) => void, fail: (error: Error) => void) {
  const rows = new Map<PlaceCategory, Spot[]>();
  // All shows only each type's best, so it reads a few of each.
  const max = types.length > 1 ? 20 : undefined;
  const stops = types.map((type) => watchCitySpots(type, cityKey, (spots) => {
    rows.set(type, spots);
    if (rows.size === types.length) next(types.map((t) => rows.get(t)!));
  }, fail, max));
  return () => stops.forEach((stop) => stop());
}

function Poll({ uid, city, cityKey, category, near }: { uid: string; city: string; cityKey: string; category: PlaceCategory | null; near?: { lat: number; lng: number } }) {
  const types = category ? [category] : PLACE_CATEGORY_KEYS;
  const { value, failed, retry } = useWatch<Spot[][]>(`${cityKey}/${category ?? 'all'}`, (next, fail) => watchTypes(types, cityKey, next, fail));
  const [seeAll, setSeeAll] = useState(false);
  // All shows the top business of each type that has one.
  const ranked = category ? value?.[0] ?? [] : (value ?? []).flatMap((spots) => spots.slice(0, 1));
  const shown = category && !seeAll ? ranked.slice(0, SPOT_TOP) : ranked;
  const blocked = useBlocked(uid);
  const details = useSpotDetails(shown);
  const router = useRouter();
  // Nothing is listed until Apple has been asked about it.
  const known = shown.filter((s) => details.found.has(s.id));
  // A pin's number is its place in the ranking, even when one above it has no pin.
  const pins = category ? shown.flatMap((s, i) => {
    const info = details.found.get(s.id);
    return info ? [{ id: s.id, lat: info.lat, lng: info.lng, title: info.name, rank: i + 1 }] : [];
  }) : [];

  return (
    <div className="space-y-3">
      {failed && (
        <div className="card space-y-2 p-4">
          <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load places. Check your connection and try again.</p>
          <button type="button" className="chip min-h-[44px] px-4" onClick={retry}>Try again</button>
        </div>
      )}
      {!value && !failed && <p role="status" className={`py-4 text-center ${NOTE}`}>Loading…</p>}
      {value && ranked.length === 0 && (
        <p className={`card p-4 ${NOTE}`}>
          {category ? `No ${PLACE_CATEGORIES[category].noun} has been suggested in ${city} yet.` : `Nothing has been suggested in ${city} yet. Pick a type to suggest the first.`}
        </p>
      )}
      {!!details.error && (
        <div className="card space-y-2 p-4">
          <p role="alert" className="text-[15px] font-black text-brown">{placeErrorMessage(details.error, 'We couldn’t get these listings from Apple Maps. Try again.')}</p>
          <button type="button" className="chip min-h-[44px] px-4" onClick={details.retry}>Try again</button>
        </div>
      )}
      {pins.length > 0 && <SpotMap points={pins} onOpen={(i) => router.push(`/app/places/${pins[i].id}`)} />}
      {known.length < shown.length && !details.error && <p role="status" className={`text-center ${NOTE}`}>Looking up listings…</p>}
      <ul className="space-y-2">
        {known.map((s) => (
          <SpotCard key={s.id} uid={uid} spot={s} info={details.found.get(s.id) ?? null} rank={category ? shown.indexOf(s) + 1 : undefined} showType={!category} blocked={blocked} />
        ))}
      </ul>
      {category && !seeAll && ranked.length > SPOT_TOP && (
        <button type="button" className="chip min-h-[44px] px-4" onClick={() => setSeeAll(true)}>See all {ranked.length}</button>
      )}
      {category && <SuggestSpot uid={uid} category={category} near={near} />}
    </div>
  );
}
