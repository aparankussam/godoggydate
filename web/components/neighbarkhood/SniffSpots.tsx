'use client';
// web/components/neighbarkhood/SniffSpots.tsx
// The top of the Sniff Spots category: the places the city's Pack goes, each with
// a one-tap "We go here", and the form to add one. The requests under "Neighbors
// asking" are ordinary posts, listed by the category page.
// Mirrors mobile/components/neighbarkhood/SniffSpots.tsx.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from '../icons';
import WhereWeGoSection, { removeSpotQuestion, spotsSharingCopy } from '../WhereWeGoSection';
import { FormError } from './formParts';
import {
  listCityPackDays, listCityPlaces, listMyPlaceTags, listNewSpots, placeErrorMessage, removePlaceTag, tagPlace, type MyPlaceTag,
} from '../../lib/places';
import { onTabVisible } from '../../lib/cityFeed';
import {
  packDayParks, placeCityKey, placeIdFor, PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, spotLine, type PlaceCategory,
} from '../../../shared/places';

interface Row { placeId: string; category: PlaceCategory; name: string; ownerCount?: number }
interface Loaded { rows: Row[]; tags: MyPlaceTag[] }

const H2 = 'font-display text-[22px] leading-none text-brown';
const FILTERS = [
  { key: null, label: 'All' },
  ...PLACE_CATEGORY_KEYS.map((key) => ({ key, label: PLACE_CATEGORIES[key].label })),
];

/** `reloadToken`: a new one reads the places again. */
export default function SniffSpots({ uid, city, state, reloadToken }: {
  uid: string; city: string; state: string | undefined; reloadToken: number;
}) {
  const cityKey = state ? placeCityKey(city, state) : null;
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<PlaceCategory | null>(null); // null: All
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false); // state alone lets a same-frame double tap through
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!cityKey) return;
    const run = ++latest.current;
    setFailed(false);
    try {
      // shortcut: 200 places and 200 new spots across all categories; query by category once a city passes that.
      const [places, spots, events, tags] = await Promise.all([
        listCityPlaces(cityKey),
        listNewSpots(cityKey),
        listCityPackDays(city).catch(() => []), // a bonus: tagged places still list without it
        listMyPlaceTags(uid),
      ]);
      const parks: Row[] = packDayParks(events, Date.now())
        .map((p) => ({ placeId: placeIdFor(cityKey, 'park', p.name), category: 'park', name: p.name }));
      const byId = new Map<string, Row>();
      for (const row of [...places, ...spots, ...parks]) if (!byId.has(row.placeId)) byId.set(row.placeId, row);
      // Counted places by count, then new spots by name.
      const rows = Array.from(byId.values())
        .sort((a, b) => (b.ownerCount ?? 0) - (a.ownerCount ?? 0) || a.name.localeCompare(b.name));
      if (run === latest.current) setData({ rows, tags });
    } catch (failure) {
      console.warn('Failed to load spots:', failure);
      if (run === latest.current) setFailed(true);
    }
  }, [cityKey, city, uid]);

  useEffect(() => { void load(); }, [load, reloadToken]);
  useEffect(() => onTabVisible(() => void load()), [load]);

  async function toggle(row: Row, own: boolean, button: HTMLButtonElement) {
    if (savingRef.current) return;
    if (own && !window.confirm(removeSpotQuestion(row.name))) return;
    savingRef.current = true;
    setSaving(row.placeId);
    setError(null);
    try {
      if (own) await removePlaceTag(uid, row.placeId);
      else await tagPlace({ category: row.category, name: row.name, shareNew: true });
    } catch (failure) {
      setError(own ? 'That didn’t go through. Please try again.' : placeErrorMessage(failure, 'That didn’t go through. Please try again.'));
    }
    await load();
    // places/ and newSpots/ are rebuilt by a server trigger after the tag write, so
    // the read above can miss it (a removed last tag still listed). Read again later.
    // shortcut: a fixed wait, not a listener; move to onSnapshot if the trigger ever lags more.
    setTimeout(() => void load(), 2500);
    savingRef.current = false;
    setSaving(null);
    // A row that moved in the new order loses focus; hand it back.
    requestAnimationFrame(() => { if (document.activeElement === document.body) button.focus(); });
  }

  const shown = data?.rows.filter((r) => !filter || r.category === filter) ?? [];

  return (
    <div className="space-y-3">
      <h2 className={H2}>Where the Pack goes</h2>
      {!cityKey ? (
        <p className="rounded-xl border-2 border-brown bg-note px-3 py-2 text-[15px] font-extrabold text-brown">
          Add your city and state to your dog’s profile to see places near you.
        </p>
      ) : (
        <>
          {/* The open form says this itself. */}
          {!adding && <p className="text-[15px] font-extrabold text-brown-mid">{spotsSharingCopy(city)}</p>}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Place category">
            {FILTERS.map((f) => (
              <button
                key={f.label} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}
                className={`chip min-h-[44px] ${filter === f.key ? 'chip-active' : ''}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {failed && (
            <>
              <FormError>We couldn’t load places. Check your connection and try again.</FormError>
              <button type="button" className="chip min-h-[44px] px-4" onClick={() => void load()}>Try again</button>
            </>
          )}
          <FormError>{error}</FormError>
          {!data && !failed && <p role="status" className="py-4 text-center text-[15px] font-extrabold text-brown-mid">Loading…</p>}
          {shown.length > 0 && (
            <ul className="space-y-2">
              {shown.map((row) => {
                const own = !!data?.tags.some((t) => t.placeId === row.placeId);
                return (
                  <li key={row.placeId} className="card flex items-center gap-2.5 p-3">
                    {/* The place's page has its map link, Pack Days and "Report this place". */}
                    <Link
                      href={`/app/places/${encodeURIComponent(row.placeId)}?name=${encodeURIComponent(row.name)}&city=${encodeURIComponent(city)}`}
                      className="min-h-[44px] min-w-0 flex-1"
                    >
                      <span className="block break-words text-[16px] font-black text-brown">{row.name}</span>
                      <span className="block text-[14px] font-extrabold text-brown-mid">{spotLine(row.ownerCount, 'this place')}</span>
                      <span className="block text-[13px] font-bold text-brown-mid">{PLACE_CATEGORIES[row.category]?.label}</span>
                    </Link>
                    {/* aria-disabled keeps keyboard focus on the button while it saves. */}
                    <button
                      type="button" aria-pressed={own} aria-disabled={saving !== null}
                      aria-label={own ? `You go here, ${row.name}. Tap to remove.` : `We go here, ${row.name}`}
                      onClick={(e) => void toggle(row, own, e.currentTarget)}
                      className={`chip min-h-[44px] flex-none aria-disabled:opacity-50 ${own ? 'chip-active' : ''}`}
                    >
                      {own && <Icon name="check" />}
                      {saving === row.placeId ? 'Saving…' : own ? 'You go here' : 'We go here'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {data && shown.length === 0 && <p className="card p-4 text-[15px] font-extrabold text-brown-mid">No spots yet. Add the first one.</p>}
          <button type="button" aria-expanded={adding} onClick={() => setAdding((open) => !open)} className="chip min-h-[44px] px-4">
            <Icon name="plus" />
            Add a spot
          </button>
          {adding && <WhereWeGoSection uid={uid} city={city} onChanged={() => void load()} refreshOn={data?.tags} />}
        </>
      )}
      <h2 className={`${H2} pt-3`}>Neighbors asking</h2>
    </div>
  );
}
