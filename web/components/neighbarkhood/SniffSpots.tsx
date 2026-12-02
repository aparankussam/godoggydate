'use client';
// web/components/neighbarkhood/SniffSpots.tsx
// The top of the Sniff Spots category: category tiles, then neighbors' requests,
// your spots and neighbors' spots, each with a one-tap "We go here", and the form
// to add one. The "Neighbors asking" requests are ordinary posts the category page passes in.
// Mirrors mobile/components/neighbarkhood/SniffSpots.tsx.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Icon } from '../icons';
import WhereWeGoSection, { removeSpotQuestion, spotsSharingCopy } from '../WhereWeGoSection';
import { FormError } from './formParts';
import { CREAM, INK, PLACE_COLORS, PlaceArt } from './TileArt';
import {
  listCityPackDays, listCityPlaces, listMyPlaceTags, listNewSpots, placeErrorMessage, removePlaceTag, tagPlace, type MyPlaceTag,
} from '../../lib/places';
import { onTabVisible } from '../../lib/cityFeed';
import {
  goHereLine, groupSpots, packDayParks, placeCityKey, placeIdFor, PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, PLACE_TOP_NEIGHBORS,
  spotLine, type PlaceCategory, type SpotRow,
} from '../../../shared/places';

interface Loaded { rows: SpotRow[]; tags: MyPlaceTag[] }
type Group = 'asking' | 'yours' | 'neighbors';

/** Your spots and neighbors' requests listed before "See all". */
export const PLACE_TOP_YOURS = 2;
export const ASKS_SHOWN = 2;

const NOTE = 'text-[15px] font-extrabold text-brown-mid';
const FILTERS = [
  { key: null, label: 'All' },
  ...PLACE_CATEGORY_KEYS.map((key) => ({ key, label: PLACE_CATEGORIES[key].label })),
];

/** `reloadToken`: a new one reads the places again.
 *  `asking`: the open requests, one node each, listed above your spots.
 *  `onAsk`: shows "Ask neighbors" at the top. */
export default function SniffSpots({ uid, city, state, reloadToken, asking = [], onAsk }: {
  uid: string; city: string; state: string | undefined; reloadToken: number;
  asking?: ReactNode[]; onAsk?: () => void;
}) {
  const cityKey = state ? placeCityKey(city, state) : null;
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<PlaceCategory | null>(null); // null: All
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState<Partial<Record<Group, boolean>>>({}); // "See all" taps
  const listRef = useRef<HTMLDivElement>(null);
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
      const parks: SpotRow[] = packDayParks(events, Date.now())
        .map((p) => ({ placeId: placeIdFor(cityKey, 'park', p.name), category: 'park', name: p.name }));
      const byId = new Map<string, SpotRow>();
      for (const row of [...places, ...spots, ...parks]) if (!byId.has(row.placeId)) byId.set(row.placeId, row);
      if (run === latest.current) setData({ rows: Array.from(byId.values()), tags });
    } catch (failure) {
      console.warn('Failed to load spots:', failure);
      if (run === latest.current) setFailed(true);
    }
  }, [cityKey, city, uid]);

  useEffect(() => { void load(); }, [load, reloadToken]);
  useEffect(() => onTabVisible(() => void load()), [load]);

  async function toggle(row: SpotRow, own: boolean) {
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
    // A row that moved to the other group loses focus; hand it back.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) listRef.current?.querySelector<HTMLElement>(`[data-spot="${row.placeId}"]`)?.focus();
    });
  }

  const { yours, neighbors } = groupSpots(data?.rows ?? [], data?.tags ?? [], filter);
  const used = new Set([...(data?.rows ?? []), ...(data?.tags ?? [])].map((r) => r.category));
  const asks = asking.length;

  function spot(row: SpotRow, own: boolean) {
    return (
      <li key={row.placeId} className="card flex items-center gap-2.5 p-3">
        <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl border-2 border-brown" style={{ backgroundColor: PLACE_COLORS[row.category] ?? PLACE_COLORS.other }}>
          <PlaceArt category={row.category in PLACE_COLORS ? row.category : 'other'} color={INK} />
        </span>
        {/* The place's page has its map link, Pack Days and "Report this place". */}
        <Link
          href={`/app/places/${encodeURIComponent(row.placeId)}?name=${encodeURIComponent(row.name)}&city=${encodeURIComponent(row.city ?? city)}`}
          className="min-h-[44px] min-w-0 flex-1"
        >
          <span className="block break-words text-[16px] font-black text-brown">{row.name}</span>
          {own
            ? goHereLine(row.ownerCount) && <span className="block text-[14px] font-extrabold text-brown-mid">{goHereLine(row.ownerCount)}</span>
            : <span className="block text-[14px] font-extrabold text-brown-mid">{spotLine(row.ownerCount, 'this place')}</span>}
          <span className="block text-[13px] font-bold text-brown-mid">{PLACE_CATEGORIES[row.category]?.label}</span>
        </Link>
        {/* aria-disabled keeps keyboard focus on the button while it saves. */}
        <button
          type="button" data-spot={row.placeId} aria-pressed={own} aria-disabled={saving !== null}
          aria-label={own ? `You go here, ${row.name}. Tap to remove.` : `We go here, ${row.name}`}
          onClick={() => void toggle(row, own)}
          className={`chip min-h-[44px] flex-none aria-disabled:opacity-50 ${own ? 'chip-active' : ''}`}
        >
          {own && <Icon name="check" />}
          {saving === row.placeId ? 'Saving…' : own ? 'You go here' : 'We go here'}
        </button>
      </li>
    );
  }

  /** A heading, the first `limit` items, and "See all N" opening the rest in place. */
  function section(key: Group, title: string, items: ReactNode[], limit: number, empty?: string, footer?: ReactNode) {
    return (
      <section className="space-y-2">
        <h2 className="font-display text-[22px] leading-none text-brown">{title}</h2>
        {items.length === 0
          ? <p className={`card p-4 ${NOTE}`}>{empty}</p>
          : key === 'asking'
            ? <div className="space-y-3">{all[key] ? items : items.slice(0, limit)}</div>
            : <ul className="space-y-2">{all[key] ? items : items.slice(0, limit)}</ul>}
        {!all[key] && items.length > limit && (
          <button type="button" className="chip min-h-[44px] px-4" onClick={() => setAll((a) => ({ ...a, [key]: true }))}>See all {items.length}</button>
        )}
        {footer}
      </section>
    );
  }

  return (
    <div className="space-y-3" ref={listRef}>
      <p className={NOTE}>The vets, parks and other places dogs here go.</p>
      <div className="flex flex-wrap gap-2">
        {cityKey && (
          <button type="button" aria-expanded={adding} onClick={() => setAdding((open) => !open)} className="chip min-h-[44px] flex-1 justify-center px-4">
            <Icon name="plus" />
            Add a spot
          </button>
        )}
        {/* Asking has a lighter gate than posting; the server explains a refusal. */}
        {onAsk && <button type="button" onClick={onAsk} className="btn-primary min-h-[44px] flex-1 px-4 py-2">Ask neighbors</button>}
      </div>
      {!cityKey && (
        <p className="rounded-xl border-2 border-brown bg-note px-3 py-2 text-[15px] font-extrabold text-brown">
          Add your city and state to your dog’s profile to see places near you.
        </p>
      )}
      {cityKey && (
        <>
          {adding && (
            <WhereWeGoSection
              city={city}
              // Shows the new spot, whatever was picked or closed.
              onAdded={() => { setFilter(null); setAll({ yours: true }); void load(); }}
            />
          )}
          <div role="group" aria-label="Place category" className="mx-auto grid w-full max-w-xs grid-cols-3 gap-2">
            {FILTERS.map((f) => {
              const selected = filter === f.key;
              const empty = !!data && (f.key ? !used.has(f.key) : used.size === 0);
              const color = selected ? CREAM : INK;
              return (
                <button
                  key={f.label} type="button" aria-pressed={selected} aria-label={empty ? `${f.label}, no spots yet` : f.label}
                  onClick={() => { setFilter(f.key); setAll({}); }}
                  className="flex aspect-square min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-brown p-1"
                  style={{ backgroundColor: selected ? INK : f.key ? PLACE_COLORS[f.key] : CREAM, color }}
                >
                  <span className={empty && !selected ? 'opacity-[0.45]' : ''}>
                    {f.key ? <PlaceArt category={f.key} color={color} /> : <span aria-hidden="true" className="flex h-8 items-center"><Icon name="view-grid" size={28} /></span>}
                  </span>
                  <span className="max-w-full break-words text-center text-[12px] font-black leading-tight">{f.label}</span>
                </button>
              );
            })}
          </div>
          {failed && (
            <>
              <FormError>We couldn’t load places. Check your connection and try again.</FormError>
              <button type="button" className="chip min-h-[44px] px-4" onClick={() => void load()}>Try again</button>
            </>
          )}
          <FormError>{error}</FormError>
        </>
      )}
      {asks > 0 && section('asking', 'Neighbors asking', asking, ASKS_SHOWN)}
      {cityKey && !data && !failed && <p role="status" className={`py-4 text-center ${NOTE}`}>Loading…</p>}
      {cityKey && data && (
        <>
          {section('yours', 'Your sniffs', yours.map((row) => spot(row, true)), PLACE_TOP_YOURS, 'You haven’t added a spot here yet.')}
          {section('neighbors', 'Neigh-sniffs', neighbors.map((row) => spot(row, false)), PLACE_TOP_NEIGHBORS, 'No neighbors’ spots here yet.',
            // Stays by the "We go here" buttons; the open form says this itself.
            !adding && <p className={NOTE}>{spotsSharingCopy(city)}</p>)}
        </>
      )}
    </div>
  );
}
