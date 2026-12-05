// shared/discoverLanding.ts
// What the Discover landing screen says and shows, the same on web and iPhone:
// the greeting, the radar, the count line, the button and the New toys strip.

import { MAX_TRIES } from './barkle';
import type { CharmInfo } from './charms';
import { seenAllHeadline } from './seenAll';

/** Exact up to 20, then rounded down, so it never claims more than was loaded. */
export function countLabel(n: number): string {
  if (n <= 20) return String(n);
  return n >= 100 ? '100+' : n >= 50 ? '50+' : '20+';
}

const dogsWord = (n: number) => (n === 1 ? 'dog' : 'dogs');

/** Kilometres for a device set to a region outside the US; stored values stay miles. */
export function usesKm(locale: string | undefined): boolean {
  const region = (locale ?? '').split('-u-')[0].split(/[-_]/).slice(1).find((part) => /^[A-Z]{2}$/.test(part));
  return !!region && region !== 'US';
}

const KM_PER_MILE = 1.609344;
export const inUnit = (miles: number, km: boolean): number => (km ? miles * KM_PER_MILE : miles);

/** A radius choice as the member reads it: "50 mi" or "80 km". */
export const radiusText = (miles: number, km: boolean): string => `${Math.round(inUnit(miles, km))} ${km ? 'km' : 'mi'}`;

const RING_SETS = [[1, 2, 5], [2, 5, 10], [10, 25, 50], [25, 50, 100], [50, 100, 200]] as const;

/** The three rings, zoomed to the farthest dog shown. With none shown, 10/25/50. */
export function radarRings(farthest: number | null): readonly [number, number, number] {
  if (farthest === null) return RING_SETS[2];
  return RING_SETS.find((set) => farthest <= set[2]) ?? RING_SETS[RING_SETS.length - 1];
}

export const RADAR_MAX_DOGS = 6;

/** `joinedAt` is the stored creation date; unset when the profile has none. */
export interface RadarCandidate { id: string; distanceMiles?: number; joinedAt?: number }

const measured = (dog: RadarCandidate) => typeof dog.distanceMiles === 'number' && dog.distanceMiles >= 0;

/** The closest six with a measured distance (newer first on ties); everyone else is "+N". */
export function radarDogs<T extends RadarCandidate>(dogs: readonly T[]): { shown: T[]; extra: number } {
  const shown = dogs
    .filter(measured)
    .sort((a, b) => a.distanceMiles! - b.distanceMiles! || (b.joinedAt ?? 0) - (a.joinedAt ?? 0))
    .slice(0, RADAR_MAX_DOGS);
  return { shown, extra: dogs.length - shown.length };
}

const ANGLE_SLOTS = [28, 53, 78, 102, 127, 152];

/** A random bearing per dog, kept for as long as `previous` is. It comes from
 *  `random` alone, never from coordinates, so the radar can't point at a home. */
export function radarAngles(ids: readonly string[], previous: Readonly<Record<string, number>>, random: () => number = Math.random): Record<string, number> {
  const out: Record<string, number> = { ...previous };
  const slotOf = (angle: number) => ANGLE_SLOTS.findIndex((slot) => Math.abs(slot - angle) <= 6);
  const taken = new Set(ids.filter((id) => id in out).map((id) => slotOf(out[id])));
  for (const id of ids) {
    if (id in out) continue;
    const free = ANGLE_SLOTS.map((_, i) => i).filter((i) => !taken.has(i));
    const pool = free.length ? free : ANGLE_SLOTS.map((_, i) => i);
    const slot = pool[Math.floor(random() * pool.length)];
    taken.add(slot);
    out[id] = ANGLE_SLOTS[slot] + (random() * 12 - 6);
  }
  return out;
}

/** Where the three rings are drawn, as parts of the radar's radius. They are
 *  spaced for reading, and a dog is placed between them by its distance. */
export const RING_AT = [0.5, 0.73, 0.94] as const;
const CENTER_AT = 0.3; // clear of the middle, so close dogs don't pile up

/** Where a dog sits on the half circle, in units of its radius: x from -1 to 1, y up from the base. */
export function radarPoint(distance: number, rings: readonly [number, number, number], angleDeg: number): { x: number; y: number } {
  const miles = [0, ...rings];
  const at = [CENTER_AT, ...RING_AT];
  const i = rings.findIndex((ring) => distance <= ring);
  const r = i < 0 ? at[3] : at[i] + ((distance - miles[i]) / (miles[i + 1] - miles[i])) * (at[i + 1] - at[i]);
  const rad = (angleDeg * Math.PI) / 180;
  return { x: r * Math.cos(rad), y: r * Math.sin(rad) };
}

export function greeting(hour: number): string {
  return hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** "7 dogs to meet · 2 fresh barks"; zero parts are left out. */
export function waitingLine(dogs: number, barks: number): string {
  return [
    dogs > 0 ? `${countLabel(dogs)} ${dogsWord(dogs)} to meet` : '',
    barks > 0 ? `${countLabel(barks)} fresh ${barks === 1 ? 'bark' : 'barks'}` : '',
  ].filter(Boolean).join(' · ');
}

export interface CountInput {
  /** Dogs to meet with a measured distance within the radius. */
  within: number;
  /** Dogs to meet known only to share the city or state. */
  elsewhere: number;
  /** "within 50 mi", or null when distances can't be measured. */
  range: string | null;
  /** The city or state those other dogs share. */
  place: string;
  /** Dogs in range that are already swiped. */
  seen: number;
}

/** The line under the radar. "within X" is only ever said of measured dogs. */
export function countLine({ within, elsewhere, range, place, seen }: CountInput): string {
  const parts: string[] = [];
  if (within > 0 && range) parts.push(`${countLabel(within)} ${dogsWord(within)} ${range}`);
  if (elsewhere > 0) parts.push(`${countLabel(elsewhere)} ${parts.length ? 'more' : dogsWord(elsewhere)} in ${place}`);
  if (parts.length) return parts.join(' · ');
  const where = range ?? `in ${place}`;
  return seen > 0 ? seenAllHeadline(seen, where) : `No dogs ${where} yet`;
}

export type LandingButton =
  | { kind: 'sniff' }
  | { kind: 'widen'; miles: number }
  | { kind: 'waitlist' }
  | { kind: 'alerts' };

export function landingButton(input: {
  dogs: number;
  /** Distances of dogs to meet beyond the radius. */
  fartherMiles: readonly number[];
  radiusMiles: number;
  options: readonly number[];
  waitlisted: boolean;
}): LandingButton {
  if (input.dogs > 0) return { kind: 'sniff' };
  if (input.fartherMiles.length) {
    const nearest = Math.min(...input.fartherMiles);
    const miles = input.options.find((o) => o > input.radiusMiles && o >= nearest);
    if (miles) return { kind: 'widen', miles };
  }
  return { kind: input.waitlisted ? 'alerts' : 'waitlist' };
}

/** A stored radius, or null when it isn't one of the choices. */
export function validRadius(value: unknown, options: readonly number[]): number | null {
  return typeof value === 'number' && options.includes(value) ? value : null;
}

/** Today's Barkle is over: solved, or out of tries. */
export function barklePlayed(history: Record<string, { solved: boolean; guesses: readonly string[] }> | undefined, puzzle: number): boolean {
  const record = history?.[String(puzzle)];
  return !!record && (record.solved || record.guesses.length >= MAX_TRIES);
}

export type ToyCard<T> = { kind: 'barkle'; done: boolean; toy: T } | { kind: 'toy'; isNew: boolean; toy: T } | { kind: 'playroom' };

/** The New toys strip: Barkle first until played, then the untried toys. */
export function toyStrip<T extends CharmInfo>(toys: readonly T[], earned: readonly string[], barkleDone: boolean): { title: string; cards: ToyCard<T>[] } {
  const barkle = toys.find((t) => t.id === 'barkle');
  const rest = toys.filter((t) => t.id !== 'barkle');
  const untried = rest.filter((t) => !earned.includes(t.id));
  const cards: ToyCard<T>[] = (untried.length ? untried : rest).map((toy) => ({ kind: 'toy', isNew: untried.length > 0, toy }));
  if (barkle) {
    const card: ToyCard<T> = { kind: 'barkle', done: barkleDone, toy: barkle };
    if (barkleDone) cards.push(card);
    else cards.unshift(card);
  }
  if (!untried.length) cards.push({ kind: 'playroom' });
  return { title: untried.length ? 'New toys' : 'Your toys', cards };
}
