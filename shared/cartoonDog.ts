// shared/cartoonDog.ts
// The radar's cartoon dogs, described once for web (SVG) and iPhone (Views):
// the parts of the drawing, its coats and sizes, and how each move swings them.

export type DogPart = 'tail' | 'legB' | 'body' | 'legF' | 'head';
export type DogColor = 'fur' | 'shade' | 'belly' | 'ink' | 'collar';

export interface DogShape {
  x: number; y: number; w: number; h: number;
  /** Corner radius. */
  r: number;
  color: DogColor;
  outline?: boolean;
  /** A fixed tilt about the middle of the bottom edge. */
  tilt?: number;
}

/** The drawing's box; the dog faces right and stands on the bottom. */
export const DOG_BOX = { w: 48, h: 36 };

/** Back to front. `pivot` is the point a part swings about. */
export const DOG_PARTS: readonly { part: DogPart; pivot: readonly [number, number]; shapes: readonly DogShape[] }[] = [
  { part: 'tail', pivot: [10, 21], shapes: [{ x: 7.5, y: 9, w: 5, h: 13, r: 2.5, color: 'shade', outline: true, tilt: -40 }] },
  { part: 'legB', pivot: [16, 25], shapes: [
    { x: 11, y: 24, w: 5, h: 11, r: 2.5, color: 'shade', outline: true },
    { x: 17, y: 24, w: 5, h: 11, r: 2.5, color: 'fur', outline: true },
  ] },
  { part: 'body', pivot: [12, 29], shapes: [
    { x: 8, y: 16, w: 30, h: 14, r: 7, color: 'fur', outline: true },
    { x: 15, y: 23, w: 17, h: 6, r: 3, color: 'belly' },
  ] },
  { part: 'legF', pivot: [31, 25], shapes: [
    { x: 27, y: 24, w: 5, h: 11, r: 2.5, color: 'shade', outline: true },
    { x: 33, y: 24, w: 5, h: 11, r: 2.5, color: 'fur', outline: true },
  ] },
  { part: 'head', pivot: [33, 20], shapes: [
    { x: 29, y: 5, w: 16, h: 16, r: 8, color: 'fur', outline: true },
    { x: 39, y: 13, w: 9, h: 7, r: 3.5, color: 'belly', outline: true },
    { x: 45, y: 13, w: 3.5, h: 3.5, r: 1.75, color: 'ink' },
    { x: 38, y: 10, w: 2.6, h: 2.6, r: 1.3, color: 'ink' },
    { x: 28, y: 6, w: 6, h: 12, r: 3, color: 'shade', outline: true },
    { x: 31, y: 19, w: 10, h: 3, r: 1.5, color: 'collar' },
  ] },
];

export interface Coat { fur: string; shade: string; belly: string }

const COATS: readonly Coat[] = [
  { fur: '#D39A55', shade: '#A06A32', belly: '#F6DFB8' },
  { fur: '#5C556B', shade: '#3A3449', belly: '#C9C3D6' },
  { fur: '#F0D9A8', shade: '#CDA866', belly: '#FFF4DC' },
  { fur: '#FBF6EE', shade: '#C98B5A', belly: '#FFFFFF' },
  { fur: '#A7ADBA', shade: '#6F7687', belly: '#E4E7EE' },
  { fur: '#8A5638', shade: '#5E3722', belly: '#D9B294' },
  { fur: '#D9744A', shade: '#A44B28', belly: '#F9D5BF' },
];

export const DOG_COLORS = { ink: '#2A1F4A', collar: '#FF5C8D' } as const;

/** A coat from the fixed palette: the same dog keeps its coat; nothing is read from photos. */
export function coatFor(id: string): Coat {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return COATS[hash % COATS.length];
}

const SCALE: Record<string, number> = { S: 0.68, M: 0.8, L: 0.93, XL: 1.05 };
export const dogScale = (size: string | undefined): number => SCALE[size ?? ''] ?? SCALE.M;

const WEEK = 7 * 24 * 60 * 60 * 1000;
export const isNewDog = (joinedAt: number | undefined, nowMs: number): boolean =>
  typeof joinedAt === 'number' && joinedAt > 0 && nowMs - joinedAt < WEEK;

export type DogMove = 'rest' | 'sniff' | 'bow' | 'zoom' | 'trot' | 'wag';

/** One part swinging back and forth: degrees and box units, half a cycle in `ms`. */
export interface Swing { r?: readonly [number, number]; x?: readonly [number, number]; y?: readonly [number, number]; ms: number }

export const DOG_MOVES: Record<DogMove, Partial<Record<DogPart | 'all', Swing>>> = {
  rest: { tail: { r: [-8, 8], ms: 900 } },
  sniff: { head: { r: [24, 32], y: [3, 4], ms: 260 }, tail: { r: [-6, 6], ms: 700 } },
  bow: { body: { r: [11, 13], ms: 340 }, legF: { r: [-64, -68], y: [1, 1], ms: 340 }, head: { r: [0, 6], y: [6, 7], ms: 340 }, tail: { r: [-28, 28], ms: 170 } },
  zoom: { all: { x: [-8, 8], y: [0, -3], ms: 380 }, legB: { r: [-45, 45], ms: 130 }, legF: { r: [45, -45], ms: 130 }, tail: { r: [-20, 20], ms: 130 } },
  trot: { all: { y: [0, -1.5], ms: 150 }, legB: { r: [-24, 24], ms: 300 }, legF: { r: [24, -24], ms: 300 }, tail: { r: [-14, 14], ms: 300 } },
  wag: { all: { y: [0, -2], ms: 320 }, head: { r: [-14, -6], ms: 640 }, tail: { r: [-36, 36], ms: 150 } },
};

const IDLE: readonly DogMove[] = ['sniff', 'bow', 'zoom'];

/** The idle routine: a pause, then one of the three moves, for `ms`. */
export function nextIdle(current: DogMove, random: () => number = Math.random): { move: DogMove; ms: number } {
  if (current !== 'rest') return { move: 'rest', ms: 1500 + random() * 3000 };
  return { move: IDLE[Math.floor(random() * IDLE.length)], ms: 2000 + random() * 1500 };
}

/** What a dog does for a reason, or null to leave it idling. */
export const meaningfulMove = (dog: { matched?: boolean; walking?: boolean }): DogMove | null =>
  dog.matched ? 'wag' : dog.walking ? 'trot' : null;
