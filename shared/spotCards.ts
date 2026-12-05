// shared/spotCards.ts
// What a Sniff Spots card, place page, map and vote sheet say. Pure rules shared
// by the web and iPhone apps; the server never needs them.

import type { Vote } from './spots';

/** Fewer votes than this and a place reads "New" instead of a percent. */
export const SCORE_MIN_VOTES = 3;

interface Totals { wags: number; growls: number }

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Wags out of all votes, rounded, or null while there are too few. */
export function wagPercent({ wags, growls }: Totals): number | null {
  const total = wags + growls;
  return total < SCORE_MIN_VOTES ? null : Math.round((wags / total) * 100);
}

export function scoreLabel(totals: Totals): string {
  const percent = wagPercent(totals);
  return percent === null ? 'New' : `${percent}% wag`;
}

/** Said beside the score on a place's page. */
export function scoreFrom(totals: Totals): string {
  const total = totals.wags + totals.growls;
  if (wagPercent(totals) !== null) return `from ${count(total, 'dog')}`;
  return total ? `${count(total, 'dog')} so far` : 'No votes yet';
}

/** "24 wags · 4 growls · 12 howls". No howl number for a spot saved before it was
 *  counted, nor with any block: the stored count includes howls a block hides. */
export function countsLine(spot: Totals & { howls?: number }, hasBlocks = false): string {
  const parts = [count(spot.wags, 'wag'), count(spot.growls, 'growl')];
  if (spot.howls !== undefined && !hasBlocks) parts.push(count(spot.howls, 'howl'));
  return parts.join(' · ');
}

type Point = { x: number; y: number };

/** The point closest to `at`, or -1 when there are none. */
export function nearestIndex(points: Point[], at: Point): number {
  let best = -1;
  let bestDistance = Infinity;
  points.forEach((p, i) => {
    const distance = (p.x - at.x) ** 2 + (p.y - at.y) ** 2;
    if (distance < bestDistance) { best = i; bestDistance = distance; }
  });
  return best;
}

/** Apple Maps directions to a Place ID. Maps ignores the ID without a `destination`,
 *  so the website sends a placeholder: no name, address or coordinates in browser
 *  history. The app, handing the link to Maps itself, sends the coordinates. */
export function directionsUrl(placeId: string, destination = 'place'): string {
  return `https://maps.apple.com/directions?destination=${encodeURIComponent(destination)}&destination-place-id=${encodeURIComponent(placeId)}`;
}

export function sendVoteLabel(vote: Vote | null): string {
  return `Send ${vote ?? 'vote'}`;
}
