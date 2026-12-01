// shared/cityFeedGroups.ts
// The Neighbarkhood lists, split into yours (with Past under it) and neighbors'.
// Web and iPhone draw these rows. Type-only imports, so node can test it.

import type { CityPost, PostTemplate } from './cityFeed';

/** How many neighbors' posts show before "See all". */
export const NEIGHBORS_SHOWN = 3;

/** Which headings are open, and whether "See all" was tapped. */
export interface FeedOpen { yours: boolean; past: boolean; neighbors: boolean; all: boolean }
export const FEED_OPEN_AT_FIRST: FeedOpen = { yours: true, past: false, neighbors: true, all: false };

export type FeedSection = 'yours' | 'past' | 'neighbors';

export type FeedRow =
  | { key: string; kind: 'section'; section: FeedSection; title: string; open: boolean }
  | { key: string; kind: 'sub'; title: string }
  | { key: string; kind: 'post'; post: CityPost }
  | { key: string; kind: 'noneMine' | 'noneNeighbors' | 'seeAll' };

/** The categories that list under subheadings, with their order. */
export interface FeedGrouping { order: string[]; of: (post: CityPost, nowMs: number) => string }

export function feedNoun(template: PostTemplate | 'all'): string {
  return template === 'walk_buddy' ? 'walks' : 'posts';
}

export function buildFeedRows(input: {
  noun: string;
  /** Already in list order; null until read. */
  mine: { posts: CityPost[]; past: CityPost[] } | null;
  /** Neighbors' loaded posts, in list order; null until read. */
  theirs: CityPost[] | null;
  /** Neighbors' live posts counted by query; undefined until counted. */
  theirCount: number | undefined;
  /** More pages of neighbors' posts can be loaded. */
  hasMore: boolean;
  open: FeedOpen;
  grouping?: FeedGrouping;
  nowMs: number;
}): FeedRow[] {
  const { noun, mine, theirs, theirCount, hasMore, open, grouping, nowMs } = input;
  const rows: FeedRow[] = [];
  const titled = (title: string, n: number | undefined) => (n === undefined ? title : `${title} (${n})`);
  const section = (name: FeedSection, title: string) =>
    rows.push({ key: name, kind: 'section', section: name, title, open: open[name] });
  const add = (name: string, posts: CityPost[], limit = posts.length) => {
    // A stable sort: the list's order holds inside each subheading.
    const sorted = grouping
      ? [...posts].sort((a, b) => grouping.order.indexOf(grouping.of(a, nowMs)) - grouping.order.indexOf(grouping.of(b, nowMs)))
      : posts;
    let last = '';
    for (const post of sorted.slice(0, limit)) {
      const title = grouping?.of(post, nowMs) ?? '';
      if (title && title !== last) rows.push({ key: `${name}:${title}`, kind: 'sub', title });
      last = title;
      rows.push({ key: post.id, kind: 'post', post });
    }
  };

  section('yours', titled(`Your ${noun}`, mine?.posts.length));
  if (open.yours && mine) {
    if (mine.posts.length === 0) rows.push({ key: 'noneMine', kind: 'noneMine' });
    else add('yours', mine.posts);
    if (mine.past.length > 0) {
      section('past', titled('Past', mine.past.length));
      // Newest ending first, with no subheadings: walk times are gone.
      if (open.past) mine.past.forEach((post) => rows.push({ key: post.id, kind: 'post', post }));
    }
  }

  // Exact once every page is in; until then the query's count, which skips closed posts.
  const count = theirs && !hasMore ? theirs.length
    : theirCount === undefined ? undefined : Math.max(theirCount, theirs?.length ?? 0);
  section('neighbors', titled(`Neighbors’ ${noun}`, count));
  if (open.neighbors && theirs) {
    if (theirs.length === 0 && !hasMore) rows.push({ key: 'noneNeighbors', kind: 'noneNeighbors' });
    else {
      add('neighbors', theirs, open.all ? theirs.length : NEIGHBORS_SHOWN);
      if (!open.all && (theirs.length > NEIGHBORS_SHOWN || hasMore)) rows.push({ key: 'seeAll', kind: 'seeAll' });
    }
  }
  return rows;
}

/** Whether the next page should load as the list's end comes into view. */
export function feedPages(open: FeedOpen): boolean {
  return open.neighbors && open.all;
}
