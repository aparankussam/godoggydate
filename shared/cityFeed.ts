// shared/cityFeed.ts
// City feed — one feed per city mixing Pack Days, structured board posts and
// lost-dog alerts. Posts use TEMPLATES (no open forum) and expire on their own.
// No imports: firebase/functions/src/cityFeedRules.ts keeps a byte-identical
// copy (checked by serverMirrors.test.ts), so the server and the apps agree.

export type PostTemplate = 'ask' | 'recommend' | 'free_lend' | 'walk_buddy' | 'found_dog' | 'heads_up' | 'sitter_swap';

/** Same five values as PlaceCategory in shared/places.ts — duplicated, not
 *  imported, because this file stays import-free so cityFeedRules.ts can
 *  mirror it byte-for-byte. Lets a "Recommend" post tag which Sniff Spots
 *  category it's about, so the two features point at each other. */
export type RecommendCategory = 'vet' | 'groomer' | 'daycare' | 'trainer' | 'park';
export const RECOMMEND_CATEGORY_KEYS: RecommendCategory[] = ['vet', 'groomer', 'daycare', 'trainer', 'park'];

export const POST_TEMPLATES: Record<
  PostTemplate,
  { label: string; emoji: string; prompt: string; placeRequired: boolean; expiryHours: number }
> = {
  ask: { label: 'Ask the Pack', emoji: '💬', prompt: 'What do you want to ask the neighbors?', placeRequired: false, expiryHours: 72 },
  recommend: { label: 'Recommend', emoji: '⭐', prompt: 'What should neighbors try, and why?', placeRequired: false, expiryHours: 14 * 24 },
  free_lend: { label: 'Up for Grabs', emoji: '🎁', prompt: 'What are you giving away or lending?', placeRequired: false, expiryHours: 7 * 24 },
  walk_buddy: { label: 'Walkies Wanted', emoji: '🦮', prompt: 'When and where are you walking?', placeRequired: true, expiryHours: 24 },
  found_dog: { label: 'Found a Pup', emoji: '🔎', prompt: 'Where did you find a dog? Describe them.', placeRequired: true, expiryHours: 72 },
  heads_up: { label: 'Heads Up', emoji: '⚠️', prompt: 'What should dog owners nearby watch out for? A coyote, a loose dog, algae, glass or poison bait.', placeRequired: true, expiryHours: 48 },
  sitter_swap: { label: 'Sitter Swap', emoji: '🤝', prompt: 'Need a sitter, or can you help? Neighbors trade dog-sitting, no money. Say when.', placeRequired: false, expiryHours: 7 * 24 },
};

export const POST_TEMPLATE_KEYS = Object.keys(POST_TEMPLATES) as PostTemplate[];

export const CITY_FEED_LIMITS = {
  maxTextLength: 280,
  maxPlaceLength: 80,
  /** New posts one member may have live at once. */
  maxLivePerAuthor: 3,
  /** How long past expiry the cleanup function waits before deleting. */
  cleanupGraceHours: 24,
  /** Account must be at least this old to post, unless they attended a Pack Day. */
  minAccountAgeDays: 3,
} as const;

/** When a post stops showing: the template's lifetime from creation. */
export function postExpiresAtMs(template: PostTemplate, createdAtMs: number): number {
  return createdAtMs + POST_TEMPLATES[template].expiryHours * 60 * 60 * 1000;
}

export function isPostLive(post: { expiresAtMs: number }, nowMs: number): boolean {
  return post.expiresAtMs > nowMs;
}

export interface PostEligibilityInput {
  profileComplete: boolean;
  accountAgeMs: number;
  /** Checked in at a Pack Day (packDays/{eventId}/checkins/{uid}). Pass false
   *  if check-ins are not available yet: the age rule alone then applies. */
  attendedPackDay: boolean;
}

/** New accounts can't post until the profile is complete AND either a few days
 *  have passed or they've attended a Pack Day. */
export function postEligibility(input: PostEligibilityInput): { ok: true } | { ok: false; message: string } {
  if (!input.profileComplete) {
    return { ok: false, message: 'Finish your dog’s profile to post to the city feed.' };
  }
  const oldEnough = input.accountAgeMs >= CITY_FEED_LIMITS.minAccountAgeDays * 24 * 60 * 60 * 1000;
  if (!oldEnough && !input.attendedPackDay) {
    return { ok: false, message: 'You can post after a few days here, or right after your first Pack Day.' };
  }
  return { ok: true };
}

export interface PostInput {
  template: PostTemplate;
  text: string;
  place: string;
  category?: RecommendCategory;
}

/** Shape check only (the content filter and contact-detail check run next to it). */
export function validatePostFields(input: { template?: unknown; text?: unknown; place?: unknown; category?: unknown }):
  | { ok: true; value: PostInput }
  | { ok: false; message: string } {
  const template = input.template;
  if (typeof template !== 'string' || !(template in POST_TEMPLATES)) {
    return { ok: false, message: 'Choose what kind of post this is.' };
  }
  const text = typeof input.text === 'string' ? input.text.replace(/\s+/g, ' ').trim() : '';
  const place = typeof input.place === 'string' ? input.place.replace(/\s+/g, ' ').trim() : '';
  if (!text) return { ok: false, message: 'Write a few words first.' };
  if (text.length > CITY_FEED_LIMITS.maxTextLength) {
    return { ok: false, message: `Keep it to ${CITY_FEED_LIMITS.maxTextLength} characters.` };
  }
  if (place.length > CITY_FEED_LIMITS.maxPlaceLength) {
    return { ok: false, message: `Keep the place to ${CITY_FEED_LIMITS.maxPlaceLength} characters.` };
  }
  if (POST_TEMPLATES[template as PostTemplate].placeRequired && !place) {
    return { ok: false, message: 'Add where, so neighbors know if it’s near them.' };
  }
  // Only "Recommend" posts can carry a Sniff Spots category — on every other
  // template it's dropped rather than rejected, since a stray field there is
  // harmless.
  const category = template === 'recommend' && RECOMMEND_CATEGORY_KEYS.includes(input.category as RecommendCategory)
    ? (input.category as RecommendCategory)
    : undefined;
  return { ok: true, value: { template: template as PostTemplate, text, place, ...(category ? { category } : {}) } };
}

// ── Feed assembly ──────────────────────────────────────────────────────────────

export type FeedItem =
  | { kind: 'lost'; id: string; authorUid: string; sortMs: number; data: Record<string, unknown> }
  | { kind: 'packday'; id: string; authorUid: string; sortMs: number }
  | { kind: 'post'; id: string; authorUid: string; sortMs: number; template: PostTemplate; text: string; place: string; claimed: boolean; category?: RecommendCategory };

/** Lost-dog alerts first (urgent), then Pack Days and posts woven together: one
 *  Pack Day after every `every` posts, so the feed is never just chatter and
 *  never an empty forum. Blocked authors are dropped. Newest posts first;
 *  soonest Pack Days first. */
export function mergeFeed(
  items: FeedItem[],
  blocked: ReadonlySet<string>,
  opts: { every?: number } = {},
): FeedItem[] {
  const every = opts.every ?? 2;
  const visible = items.filter((i) => !blocked.has(i.authorUid));
  const lost = visible.filter((i) => i.kind === 'lost').sort((a, b) => b.sortMs - a.sortMs);
  const days = visible.filter((i) => i.kind === 'packday').sort((a, b) => a.sortMs - b.sortMs);
  const posts = visible.filter((i) => i.kind === 'post').sort((a, b) => b.sortMs - a.sortMs);

  const out: FeedItem[] = [...lost];
  if (days.length > 0) out.push(days.shift()!); // a Pack Day always leads the feed
  while (posts.length > 0 || days.length > 0) {
    for (let n = 0; n < every && posts.length > 0; n++) out.push(posts.shift()!);
    if (days.length > 0) out.push(days.shift()!);
    else if (posts.length === 0) break;
  }
  return out;
}

// ── One-tap answers ────────────────────────────────────────────────────────────

export type ResponseKind = 'in' | 'want' | 'help' | 'same' | 'seen' | 'all_clear' | 'mine';
/** Who may see who answered: everyone, only the post's author, or nobody. */
export type ResponseVisibility = 'everyone' | 'author' | 'none';
export type ResponseCounts = Partial<Record<ResponseKind, number>>;

export const POST_RESPONSES: Record<PostTemplate, ReadonlyArray<{ kind: ResponseKind; label: string; visibility: ResponseVisibility }>> = {
  ask: [{ kind: 'same', label: 'Same question', visibility: 'none' }],
  recommend: [],
  free_lend: [{ kind: 'want', label: 'I\'d like it', visibility: 'author' }],
  walk_buddy: [{ kind: 'in', label: 'I\'m in', visibility: 'everyone' }],
  found_dog: [
    { kind: 'mine', label: 'Might be mine', visibility: 'author' },
    { kind: 'seen', label: 'Saw them too', visibility: 'author' },
  ],
  heads_up: [
    { kind: 'seen', label: 'Seen it too', visibility: 'none' },
    { kind: 'all_clear', label: 'All clear now', visibility: 'none' },
  ],
  sitter_swap: [{ kind: 'help', label: 'I can help', visibility: 'author' }],
};

/** Whether this member may give this answer to this post, and who will see it. */
export function responseGate(input: {
  template: PostTemplate; kind: ResponseKind; authorUid: string; uid: string;
  expiresAtMs: number; claimed: boolean; nowMs: number; profileComplete: boolean; blocked: boolean;
}): { ok: true; visibility: ResponseVisibility } | { ok: false; message: string } {
  if (input.uid === input.authorUid) return { ok: false, message: 'This is your own post.' };
  // Blocked either way: the message must not reveal who blocked whom.
  if (input.blocked) return { ok: false, message: 'You can’t answer this post.' };
  if (!isPostLive(input, input.nowMs)) return { ok: false, message: 'This post has expired.' };
  if (input.claimed) return { ok: false, message: 'This one is already taken care of.' };
  if (!input.profileComplete) return { ok: false, message: 'Finish your dog’s profile to answer posts.' };
  const answer = POST_RESPONSES[input.template]?.find((r) => r.kind === input.kind);
  if (!answer) return { ok: false, message: 'That answer doesn’t fit this post.' };
  return { ok: true, visibility: answer.visibility };
}

/** New counts after a member's one answer changes from `previous` to `next`
 *  (null = no answer). */
export function applyResponse(counts: ResponseCounts, previous: ResponseKind | null, next: ResponseKind | null): ResponseCounts {
  const out = { ...counts };
  if (previous === next) return out;
  if (previous) out[previous] = Math.max(0, (out[previous] ?? 0) - 1);
  if (next) out[next] = (out[next] ?? 0) + 1;
  return out;
}

/** The summary under a post, or null when nobody has given that answer. Dog
 *  names are only used for 'in', the one answer everyone may see. */
export function responseLine(kind: ResponseKind, count: number, names: string[]): string | null {
  if (count <= 0) return null;
  const one = count === 1;
  switch (kind) {
    case 'in': {
      const shown = names.slice(0, count);
      if (shown.length === 0) return `${count} ${one ? 'dog is' : 'dogs are'} in`;
      const others = count - shown.length;
      const parts = others > 0 ? [...shown, `${others} ${others === 1 ? 'other' : 'others'}`] : shown;
      const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
      return `${list} ${one ? 'is' : 'are'} in`;
    }
    case 'want': return `${count} ${one ? 'dog' : 'dogs'} would like it`;
    case 'help': return `${count} ${one ? 'neighbor' : 'neighbors'} can help`;
    case 'same': return `${count} ${one ? 'has' : 'have'} the same question`;
    case 'seen': return `Seen by ${count} ${one ? 'neighbor' : 'neighbors'}`;
    case 'all_clear': return `${count} ${one ? 'says' : 'say'} all clear`;
    case 'mine': return `${count} ${one ? 'says' : 'say'} it might be theirs`;
  }
}

// ── Client reads ───────────────────────────────────────────────────────────────

export interface CityPost {
  id: string; authorUid: string; authorDogName: string; template: PostTemplate;
  text: string; place: string; claimed: boolean; category?: RecommendCategory;
  createdAtMs: number; expiresAtMs: number; responseCounts: ResponseCounts;
}

/** A cityPosts/ document as read by the apps; older posts lack some fields. */
export function toCityPost(id: string, data: Record<string, unknown>): CityPost {
  return {
    id,
    authorUid: String(data.authorUid ?? ''),
    authorDogName: String(data.authorDogName || 'A dog'),
    template: data.template as PostTemplate,
    text: String(data.text ?? ''),
    place: String(data.place ?? ''),
    claimed: data.claimed === true,
    ...(typeof data.category === 'string' ? { category: data.category as RecommendCategory } : {}),
    createdAtMs: Number(data.createdAtMs ?? 0),
    expiresAtMs: Number(data.expiresAtMs ?? 0),
    responseCounts: (data.responseCounts ?? {}) as ResponseCounts,
  };
}

export function visiblePosts(posts: CityPost[], blocked: ReadonlySet<string>, nowMs: number): CityPost[] {
  return posts.filter((p) => isPostLive(p, nowMs) && !blocked.has(p.authorUid));
}

export function visibleAnswers<T extends { uid: string }>(answers: T[], blocked: ReadonlySet<string>): T[] {
  return answers.filter((a) => !blocked.has(a.uid));
}

export const POSTS_PAGE_SIZE = 30;

/** One page of visible posts. The query can't filter expiry or blocks, so this
 *  keeps fetching while a batch filters to nothing and more remain. */
export async function fillPage<C>(
  fetchBatch: (cursor: C | null) => Promise<{ posts: CityPost[]; cursor: C | null }>,
  blocked: ReadonlySet<string>,
  nowMs: number,
  cursor: C | null = null,
): Promise<{ posts: CityPost[]; cursor: C | null }> {
  for (;;) {
    const batch = await fetchBatch(cursor);
    const posts = visiblePosts(batch.posts, blocked, nowMs);
    if (posts.length > 0 || batch.cursor === null) return { posts, cursor: batch.cursor };
    cursor = batch.cursor;
  }
}

export type CategoryCounts = {
  all: number;
  byTemplate: Record<PostTemplate, { count: number; newCount: number; newest?: CityPost }>;
};

const EMPTY_TILE: Record<PostTemplate, string> = {
  walk_buddy: 'Plan the first walk',
  free_lend: 'Give the first thing',
  recommend: 'Ask the first one',
  sitter_swap: 'Start a swap',
  ask: 'Ask the first one',
  heads_up: 'All quiet',
  found_dog: 'None right now',
};

/** The line under a category tile. */
export function tileDetail(template: PostTemplate, count: number, newCount: number, newest?: CityPost): string {
  if (count <= 0) return EMPTY_TILE[template];
  if (newest && template === 'heads_up') {
    const chars = Array.from(newest.text); // by code point, so an emoji is never cut in half
    return chars.length > 28 ? `${chars.slice(0, 28).join('')}…` : newest.text;
  }
  if (newest && template === 'found_dog') return `Near ${newest.place}`;
  return newCount > 0 ? `${newCount} new` : 'Nothing new';
}

export function timeLeft(expiresAtMs: number, nowMs: number): string {
  const hours = Math.floor((expiresAtMs - nowMs) / (60 * 60 * 1000));
  if (hours < 1) return 'ends soon';
  if (hours < 24) return `${hours}h left`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} left`;
}
