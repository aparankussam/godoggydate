// shared/feedFaces.ts
// What a feed card shows of other members: the photo stack of who's in on a walk,
// and the preview of its newest reply.

import { responseLine } from './cityFeed';

export interface FaceDog { uid: string; name: string; photo?: string | null }

const FACES = 3;
const NAMES = 2;

/** Up to three photos, "+N" for the rest, and "Biscuit, Rex and 1 more are in".
 *  `dogs` are the cards loaded so far; `count` is the post's own. Null when nobody is in. */
export function whosInStack<T extends FaceDog>(count: number, dogs: readonly T[]): { faces: T[]; more: number; line: string } | null {
  if (count <= 0) return null;
  const faces = dogs.slice(0, Math.min(FACES, count));
  const named = faces.slice(0, NAMES).map((d) => d.name);
  const others = count - named.length;
  const line = named.length && others
    ? `${named.join(', ')} and ${others} more are in`
    : responseLine('in', count, named) ?? '';
  return { faces, more: faces.length ? count - faces.length : 0, line };
}

/** How many of the newest replies to read for the preview: one, or a few more for
 *  a member with blocks, so a blocked member's reply can be skipped.
 *  shortcut: if all of those are blocked there is no preview; read further if that happens in practice. */
export function previewReadLimit(hasBlocks: boolean): number {
  return hasBlocks ? 5 : 1;
}

/** The link under the preview, or null when the preview is the only reply. The
 *  count includes replies a member with blocks may not see, so they get none. */
export function seeAllText(replyCount: number, hasBlocks: boolean): string | null {
  if (hasBlocks) return 'See all replies';
  return replyCount > 1 ? `See all ${replyCount}` : null;
}
