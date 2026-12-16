// shared/discoverLanding.ts
// What the Discover landing screen says and shows, the same on web and iPhone:
// the greeting, the radius, and the one bark and toy.

import { MAX_TRIES } from './barkle';
import type { CharmInfo } from './charms';
import type { PostTemplate } from './cityFeed';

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
const inUnit = (miles: number, km: boolean): number => (km ? miles * KM_PER_MILE : miles);

/** A radius choice as the member reads it: "50 mi" or "80 km". */
export const radiusText = (miles: number, km: boolean): string => `${Math.round(inUnit(miles, km))} ${km ? 'km' : 'mi'}`;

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

/** A stored radius, or null when it isn't one of the choices. */
export function validRadius(value: unknown, options: readonly number[]): number | null {
  return typeof value === 'number' && options.includes(value) ? value : null;
}

/** Today's Barkle is over: solved, or out of tries. */
export function barklePlayed(history: Record<string, { solved: boolean; guesses: readonly string[] }> | undefined, puzzle: number): boolean {
  const record = history?.[String(puzzle)];
  return !!record && (record.solved || record.guesses.length >= MAX_TRIES);
}

const ASKS: readonly PostTemplate[] = ['ask', 'walk_buddy', 'sitter_swap'];

/** The one bark the landing shows: the newest that asks for an answer, else the newest.
 *  Never the member's own: it was sold to them as news from neighbors. */
export function pickBark<T extends { template: PostTemplate; authorUid: string }>(open: readonly T[], uid: string): T | null {
  const others = open.filter((p) => p.authorUid !== uid);
  return others.find((p) => ASKS.includes(p.template)) ?? others[0] ?? null;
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
