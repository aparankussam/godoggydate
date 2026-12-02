// shared/cityFeedGroups.ts
// The Neighbarkhood's list of neighbors' posts. Web and iPhone draw these rows. Type-only imports, so node can test it.

import type { CityPost, PostTemplate } from './cityFeed';

/** The categories that list under subheadings, with their order. */
export interface FeedGrouping { order: string[]; of: (post: CityPost, nowMs: number) => string }

/** How many neighbors' posts show before "See all", under any pinned ones. */
export const NEIGHBOR_ROWS_SHOWN = 4;

export type NeighborRow =
  | { key: string; kind: 'sub'; title: string }
  | { key: string; kind: 'post'; post: CityPost; pinned: boolean }
  | { key: 'quiet'; kind: 'quiet' }
  | { key: 'seeAll'; kind: 'seeAll'; count: number | undefined };

/** The Neigh-barks list on home and in a category. `short`: load the next page,
 *  since this one left fewer than the rows that should show. */
export function neighborRows(input: {
  /** Neighbors' loaded posts (never yours or blocked), in list order; null until read. */
  theirs: CityPost[] | null;
  pinned: CityPost[];
  /** Neighbors' posts this list can show; undefined until counted. */
  count: number | undefined;
  hasMore: boolean;
  all: boolean;
  hideClosed: boolean;
  /** Types listed only through `pinned`. */
  skip: readonly PostTemplate[];
  grouping?: FeedGrouping;
  nowMs: number;
}): { rows: NeighborRow[]; short: boolean } {
  const { theirs, pinned, count, hasMore, all, hideClosed, skip, grouping, nowMs } = input;
  if (!theirs) return { rows: [], short: false };
  const list = theirs.filter((p) => !skip.includes(p.template) && !(hideClosed && p.closedAtMs > 0)
    && !pinned.some((q) => q.id === p.id));
  const sorted = grouping
    ? [...list].sort((a, b) => grouping.order.indexOf(grouping.of(a, nowMs)) - grouping.order.indexOf(grouping.of(b, nowMs)))
    : list;
  const rows: NeighborRow[] = pinned.map((post) => ({ key: post.id, kind: 'post', post, pinned: true }));
  let last = '';
  for (const post of all ? sorted : sorted.slice(0, NEIGHBOR_ROWS_SHOWN)) {
    const title = grouping?.of(post, nowMs) ?? '';
    if (title && title !== last) rows.push({ key: `sub:${title}`, kind: 'sub', title });
    last = title;
    rows.push({ key: post.id, kind: 'post', post, pinned: false });
  }
  if (rows.length === 0 && !hasMore) rows.push({ key: 'quiet', kind: 'quiet' });
  if (!all && (sorted.length > NEIGHBOR_ROWS_SHOWN || hasMore)) {
    rows.push({ key: 'seeAll', kind: 'seeAll', count: hasMore ? count : sorted.length });
  }
  return { rows, short: !all && hasMore && sorted.length < NEIGHBOR_ROWS_SHOWN };
}
