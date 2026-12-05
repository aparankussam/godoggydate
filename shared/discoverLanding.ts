// shared/discoverLanding.ts
// What the Discover landing screen says and shows, the same on web and iPhone:
// the greeting, the radar, the count line, the button and the New toys strip.

import { MAX_TRIES } from './barkle';
import type { CharmInfo } from './charms';
import type { PostTemplate } from './cityFeed';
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

/** The room one dog and its badge take, in units of the radar's radius. */
const TOKEN = { w: 0.46, h: 0.37 };

/** Below this much room a token would be mostly covered. */
const MIN_ROOM = 0.5;

/** Tries at a layout before settling for one where tokens overlap. */
const LAYOUTS = 25;

/** A bearing per dog, kept for as long as `previous` is. Tried in random order,
 *  the first that doesn't cover another dog wins; a layout that leaves any dog
 *  covered is drawn again. A dog with no usable spot gets none and counts towards
 *  "+N". It comes from `random` and the drawn distances alone, never from
 *  coordinates, so the radar can't point at a home. */
export function radarAngles(
  dogs: readonly { id: string; distance: number }[],
  rings: readonly [number, number, number],
  previous: Readonly<Record<string, number>>,
  random: () => number = Math.random,
): Record<string, number> {
  let kept = layout(dogs, rings, previous, random);
  for (let i = 1; i < LAYOUTS && !kept.clear; i++) {
    const next = layout(dogs, rings, previous, random);
    const more = Object.keys(next.angles).length - Object.keys(kept.angles).length;
    if (next.clear || more > 0 || (more === 0 && next.tightest > kept.tightest)) kept = next;
  }
  return kept.angles;
}

function layout(
  dogs: readonly { id: string; distance: number }[],
  rings: readonly [number, number, number],
  previous: Readonly<Record<string, number>>,
  random: () => number,
): { angles: Record<string, number>; tightest: number; clear: boolean } {
  const out: Record<string, number> = { ...previous };
  const placed = dogs.filter((d) => d.id in out).map((d) => radarPoint(d.distance, rings, out[d.id]));
  let tightest = 2;
  let left = 0;
  for (const dog of dogs) {
    if (dog.id in out) continue;
    const choices = Array.from({ length: 25 }, (_, i) => ({ angle: 18 + i * 6, order: random() })).sort((a, b) => a.order - b.order);
    let best = { angle: choices[0].angle, room: -1 };
    for (const { angle } of choices) {
      const at = radarPoint(dog.distance, rings, angle);
      // 1 or more means the two tokens don't touch.
      const room = Math.min(2, ...placed.map((o) => Math.max(Math.abs(at.x - o.x) / TOKEN.w, Math.abs(at.y - o.y) / TOKEN.h)));
      if (room > best.room) best = { angle, room };
      if (room >= 1) break;
    }
    if (best.room < MIN_ROOM) { left += 1; continue; }
    tightest = Math.min(tightest, best.room);
    out[dog.id] = best.angle;
    placed.push(radarPoint(dog.distance, rings, best.angle));
  }
  return { angles: out, tightest, clear: !left && tightest >= 1 };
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
  if (seen > 20) return `You’ve seen ${countLabel(seen)} dogs ${where}`;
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

const ASKS: readonly PostTemplate[] = ['ask', 'walk_buddy', 'sitter_swap'];

/** The one bark the landing shows: the newest that asks for an answer, else the newest. */
export function pickBark<T extends { template: PostTemplate }>(open: readonly T[]): T | null {
  return open.find((p) => ASKS.includes(p.template)) ?? open[0] ?? null;
}

/** "See all · 4", or "See all · 12+" when the read stopped before the end. */
export function seeAllBarks(count: number, capped: boolean): string {
  return `See all · ${countLabel(count)}${capped ? '+' : ''}`;
}

/** The one toy the landing shows: Barkle until played, then an untried toy. */
export function oneToy<T extends CharmInfo>(toys: readonly T[], earned: readonly string[], barkleDone: boolean): { kind: 'barkle' | 'toy'; toy: T } | null {
  const barkle = toys.find((t) => t.id === 'barkle');
  if (barkle && !barkleDone) return { kind: 'barkle', toy: barkle };
  const toy = toys.find((t) => t.id !== 'barkle' && !earned.includes(t.id));
  return toy ? { kind: 'toy', toy } : null;
}
