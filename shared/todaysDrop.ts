// shared/todaysDrop.ts
// Today's drop, the one card stack on the Discover landing: which dogs and Pack
// Days go in, what a card says, and what shows when it runs out.

import { cautionCountOf } from './utils/matchingEngine';
import type { CompatibilityResult } from './types';
import { isPast, sameCity, spotsLeft, type PackDay } from './packDay';
import { radiusText } from './discoverLanding';

export const DROP_MAX_DOGS = 5;
export const DROP_MAX_PACK_DAYS = 2;

export interface DropDogLike { id: string; compat: Pick<CompatibilityResult, 'score' | 'warnings' | 'limits'> }

/** sortFeed's order: pairings that trip a declared limit last, then best fit. */
export function rankDropDogs<T extends DropDogLike>(dogs: readonly T[]): T[] {
  const tripped = (d: T) => (cautionCountOf(d.compat) > 0 ? 1 : 0);
  return [...dogs].sort((a, b) => tripped(a) - tripped(b) || b.compat.score - a.compat.score);
}

/** The one line under a dog's name: why these two, never the paperwork or the distance. */
export function dropReason(reasons: readonly string[], breed: string): string {
  return reasons.find((r) => !/vaccinated|vet check|close by/i.test(r)) ?? breed;
}

const AGE_WORDS: Record<string, string> = { puppy: 'Pup', adult: 'Adult', senior: 'Senior' };

/** "Pup · Under 1 mi". An unknown part is left out. */
export function dropSticker(age: string | undefined, miles: number | undefined, km: boolean): string {
  let distance = '';
  if (typeof miles === 'number' && miles >= 0) {
    const shown = km ? miles * 1.609344 : miles;
    distance = shown < 1 ? `Under 1 ${km ? 'km' : 'mi'}` : radiusText(miles, km);
  }
  return [age ? AGE_WORDS[age] ?? '' : '', distance].filter(Boolean).join(' · ');
}

/** Upcoming Pack Days in the member's city that they could still join, soonest first. */
export function dropPackDays(
  events: readonly PackDay[],
  viewer: { uid: string; city: string; state: string; smallDog: boolean; blocked: ReadonlySet<string> },
  nowMs: number,
): PackDay[] {
  return events
    .filter((e) =>
      e.status === 'open' && !isPast(e, nowMs) && sameCity(e.city, viewer.city) && sameCity(e.state, viewer.state) &&
      e.hostUid !== viewer.uid && !e.attendeeUids.includes(viewer.uid) && spotsLeft(e) > 0 &&
      !viewer.blocked.has(e.hostUid) && (!e.smallDogsOnly || viewer.smallDog))
    .sort((a, b) => a.startsAtMs - b.startsAtMs);
}

/** "today", "tomorrow", else the weekday of the host's calendar date. */
export function packDayWhenWord(localDate: string, now: Date): string {
  const [y, m, d] = localDate.split('-').map(Number);
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? '';
}

/** What the device remembers of today's drop. Ids are "dog:<id>" or "day:<id>";
 *  `done` are the ones the member swiped or joined, `hidden` the bare ids of Pack Days skipped. */
export interface DropRecord { day: string; ids: string[]; hidden: string[]; done?: string[] }

export function toDropRecord(value: unknown): DropRecord | null {
  const v = value as Partial<DropRecord> | null;
  if (!v || typeof v.day !== 'string' || !Array.isArray(v.ids) || !Array.isArray(v.hidden)) return null;
  const strings = (list: unknown[]) => list.filter((x): x is string => typeof x === 'string');
  const record: DropRecord = { day: v.day, ids: strings(v.ids), hidden: strings(v.hidden) };
  if (Array.isArray(v.done)) record.done = strings(v.done);
  return record;
}

const keys = (prefix: 'dog' | 'day', ids: readonly string[]) => ids.map((id) => `${prefix}:${id}`);

/** The drop's places that are spoken for: still available, or already used. A card
 *  that left on its own (radius change, a nearer dog, a half-loaded read) is neither. */
function held(record: DropRecord, dogIds: readonly string[], dayIds: readonly string[]): string[] {
  const open = new Set([...keys('dog', dogIds), ...keys('day', dayIds), ...keys('day', record.hidden), ...(record.done ?? [])]);
  return record.ids.filter((id) => open.has(id));
}

/** How many cards today's drop holds: the bars. */
export function dropTotal(record: DropRecord, dogIds: readonly string[], dayIds: readonly string[]): number {
  return held(record, dogIds, dayIds).length;
}

/** The drop is fixed for the day: later arrivals only fill places still free.
 *  `acted` are the keys known to be swiped or joined. */
export function nextDrop(
  stored: DropRecord | null, today: string, dogIds: readonly string[], dayIds: readonly string[], acted: readonly string[] = [],
): DropRecord {
  const kept: DropRecord = stored?.day === today ? stored : { day: today, ids: [], hidden: [] };
  const used = acted.filter((id) => kept.ids.includes(id) && !kept.done?.includes(id));
  const marked = used.length ? { ...kept, done: [...(kept.done ?? []), ...used] } : kept;
  const taken = held(marked, dogIds, dayIds);
  const fill = (prefix: 'dog' | 'day', available: readonly string[], max: number) => {
    const free = max - taken.filter((id) => id.startsWith(`${prefix}:`)).length;
    return keys(prefix, available.filter((id) => prefix === 'dog' || !marked.hidden.includes(id)))
      .filter((id) => !marked.ids.includes(id))
      .slice(0, Math.max(0, free));
  };
  const added = [...fill('dog', dogIds, DROP_MAX_DOGS), ...fill('day', dayIds, DROP_MAX_PACK_DAYS)];
  return added.length ? { ...marked, ids: [...marked.ids, ...added] } : marked;
}

/** The cards still to act on: dogs first, each in the order it joined the drop. */
export function dropLeft(record: DropRecord, dogIds: readonly string[], dayIds: readonly string[]): string[] {
  const open = new Set([...keys('dog', dogIds), ...keys('day', dayIds.filter((id) => !record.hidden.includes(id)))]);
  const of = (prefix: string, max: number) => {
    const mine = record.ids.filter((id) => id.startsWith(prefix));
    const gone = mine.filter((id) => !open.has(id) && record.done?.includes(id)).length;
    // A card that left and came back after its place was refilled waits for tomorrow.
    return mine.filter((id) => open.has(id)).slice(0, Math.max(0, max - gone));
  };
  return [...of('dog:', DROP_MAX_DOGS), ...of('day:', DROP_MAX_PACK_DAYS)];
}

export type DropState = 'card' | 'finished' | 'sniffed' | 'first';

/** card: one to act on. finished: drop used up, more dogs in the deck.
 *  sniffed: nobody left, though there were dogs. first: nobody has been here. */
export function dropState({ total, left, moreDogs, seen }: { total: number; left: number; moreDogs: number; seen: number }): DropState {
  if (left > 0) return 'card';
  if (moreDogs > 0) return 'finished';
  return total > 0 || seen > 0 ? 'sniffed' : 'first';
}
