// shared/cityFeed.ts
// Neighbarkhood — each city's structured board posts. Posts use TEMPLATES (no
// open forum) and expire on their own.
// No imports: firebase/functions/src/cityFeedRules.ts keeps a byte-identical
// copy (checked by serverMirrors.test.ts), so the server and the apps agree.

export type PostTemplate = 'ask' | 'recommend' | 'free_lend' | 'walk_buddy' | 'found_dog' | 'heads_up' | 'sitter_swap';

/** Same values as PlaceCategory in shared/places.ts — duplicated, not
 *  imported, because this file stays import-free so cityFeedRules.ts can
 *  mirror it byte-for-byte. Lets a "Recommend" post tag which Sniff Spots
 *  category it's about, so the two features point at each other. */
export type RecommendCategory = 'vet' | 'groomer' | 'daycare' | 'trainer' | 'park' | 'petstore' | 'sitter' | 'other';
export const RECOMMEND_CATEGORY_KEYS: RecommendCategory[] = ['vet', 'groomer', 'daycare', 'trainer', 'park', 'petstore', 'sitter', 'other'];

export const POST_TEMPLATES: Record<
  PostTemplate,
  { label: string; emoji: string; prompt: string; placeRequired: boolean; expiryHours: number }
> = {
  ask: { label: 'Ask the Pack', emoji: '💬', prompt: 'What do you want to ask the neighbors?', placeRequired: false, expiryHours: 72 },
  recommend: { label: 'Sniff Spots', emoji: '⭐', prompt: 'Which kind of place are you looking for?', placeRequired: false, expiryHours: 7 * 24 },
  free_lend: { label: 'Up for Grabs', emoji: '🎁', prompt: 'What are you giving away or lending?', placeRequired: false, expiryHours: 7 * 24 },
  walk_buddy: { label: 'Walkies', emoji: '🦮', prompt: 'When and where are you walking?', placeRequired: true, expiryHours: 24 },
  found_dog: { label: 'Found a Dog', emoji: '🔎', prompt: 'Where did you find a dog? Describe them.', placeRequired: true, expiryHours: 72 },
  heads_up: { label: 'Heads Up', emoji: '⚠️', prompt: 'What should dog owners nearby watch out for? A coyote, a loose dog, algae, glass or poison bait.', placeRequired: true, expiryHours: 48 },
  sitter_swap: { label: 'Sitter Swap', emoji: '🤝', prompt: 'Need a sitter, or can you help? Neighbors trade dog-sitting, no money. Say when.', placeRequired: false, expiryHours: 7 * 24 },
};

export const POST_TEMPLATE_KEYS = Object.keys(POST_TEMPLATES) as PostTemplate[];

export const CITY_FEED_LIMITS = {
  maxTextLength: 280,
  maxPlaceLength: 80,
  /** New posts one member may have live at once. */
  maxLivePerAuthor: 100,
  /** Account must be at least this old to post, unless they attended a Pack Day. */
  minAccountAgeDays: 3,
  maxRepliesPerDay: 20,
  /** One-tap answer changes a day, cheers included. */
  maxAnswersPerDay: 60,
  /** Least time between two pushes about answers on one post. */
  postPushGapMs: 60 * 60 * 1000,
  maxChatTextLength: 500,
  maxChatMessagesPerDay: 200,
  /** New picks (new chats) one poster may make a day. */
  maxPicksPerDay: 10,
  /** A private chat is removed this long after the pick. */
  chatLifeMs: 7 * 24 * 60 * 60 * 1000,
  /** Least time between two "New message" pushes to one member of one chat. */
  chatPushGapMs: 10 * 60 * 1000,
} as const;

/** A walk with a start time keeps showing this long after it starts. */
export const WALK_SHOWN_AFTER_START_MS = 2 * 60 * 60 * 1000;
/** Walks can start at most this far ahead (any time on the 7th day). */
const WALK_MAX_AHEAD_MS = 8 * 24 * 60 * 60 * 1000;

/** The only kinds of post that may carry a photo. */
export const PHOTO_TEMPLATES: readonly PostTemplate[] = ['free_lend', 'found_dog'];

export type SitterSwap = 'need' | 'offer';
export const SITTER_SWAP_LABELS: Record<SitterSwap, string> = { need: 'In need', offer: 'Can help' };

function isSitterSwap(value: unknown): value is SitterSwap {
  return value === 'need' || value === 'offer';
}

/** When a post stops showing: 2 hours after a walk's start, else the template's lifetime from creation. */
export function postExpiresAtMs(template: PostTemplate, createdAtMs: number, startsAtMs?: number): number {
  if (template === 'walk_buddy' && startsAtMs) return startsAtMs + WALK_SHOWN_AFTER_START_MS;
  return createdAtMs + POST_TEMPLATES[template].expiryHours * 60 * 60 * 1000;
}

/** Why a walk can't start then, or null when it can. */
export function walkStartProblem(startsAtMs: number, nowMs: number): string | null {
  if (startsAtMs <= nowMs) return 'Pick a time that hasn’t passed.';
  if (startsAtMs - nowMs > WALK_MAX_AHEAD_MS) return 'Walks can be planned up to 7 days ahead.';
  return null;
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
  /** Walks only: the start, with the poster's wall-clock day ('YYYY-MM-DD') and time ('HH:MM'). */
  startsAtMs?: number;
  localDate?: string;
  localTime?: string;
  /** Sitter Swap only. */
  swap?: SitterSwap;
}

const LOCAL_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const LOCAL_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Shape check only (the content filter and contact-detail check run next to it). */
export function validatePostFields(input: {
  template?: unknown; text?: unknown; place?: unknown; category?: unknown;
  startsAtMs?: unknown; localDate?: unknown; localTime?: unknown; swap?: unknown;
}):
  | { ok: true; value: PostInput }
  | { ok: false; message: string } {
  const template = input.template;
  if (typeof template !== 'string' || !(template in POST_TEMPLATES)) {
    return { ok: false, message: 'Choose what kind of post this is.' };
  }
  const text = typeof input.text === 'string' ? input.text.replace(/\s+/g, ' ').trim() : '';
  const place = typeof input.place === 'string' ? input.place.replace(/\s+/g, ' ').trim() : '';
  // Start fields count only on walks; elsewhere they're dropped like a stray category.
  const startFields = template === 'walk_buddy' ? [input.startsAtMs, input.localDate, input.localTime] : [];
  const sent = startFields.filter((f) => f !== undefined && f !== null).length;
  let start: { startsAtMs: number; localDate: string; localTime: string } | null = null;
  if (sent > 0) {
    const { startsAtMs, localDate, localTime } = input;
    const valid = sent === 3 && typeof startsAtMs === 'number' && Number.isFinite(startsAtMs) && startsAtMs > 0
      && typeof localDate === 'string' && LOCAL_DATE.test(localDate)
      && typeof localTime === 'string' && LOCAL_TIME.test(localTime);
    if (!valid) return { ok: false, message: 'Pick a day and a time.' };
    start = { startsAtMs: startsAtMs as number, localDate: localDate as string, localTime: localTime as string };
  }
  if (!text && !start) return { ok: false, message: 'Write a few words first.' };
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
  const swap = template === 'sitter_swap' && isSitterSwap(input.swap) ? input.swap : undefined;
  return {
    ok: true,
    value: { template: template as PostTemplate, text, place, ...(category ? { category } : {}), ...(start ?? {}), ...(swap ? { swap } : {}) },
  };
}

// ── Contact details ────────────────────────────────────────────────────────────

const CONTACT_PATTERN = /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|me|app)\b|@|\b\d{3}[\s.-]?\d{3}[\s.-]?\d{4}\b/i;

/** Links, emails or a phone number, however it's spaced or punctuated: seven
 *  digits in a row once spaces and ( ) . + - are gone. Times ("6:00-7:30") and
 *  dates ("June 5 at 10") keep their colons and words, so they pass. */
export function hasContactDetails(text: string): boolean {
  return CONTACT_PATTERN.test(text) || /\d{7,}/.test(text.replace(/[\s().+-]/g, ''));
}

// ── Endings ────────────────────────────────────────────────────────────────────

export type PickEnding = 'gifted' | 'sorted' | 'reunited';
export type PostOutcome = 'answered' | 'all_clear' | 'closed' | 'cancelled' | PickEnding;
export type CloseAction = 'close' | 'answered' | 'all_clear' | 'cancel' | 'claim' | PickEnding; // 'claim' = older builds
export type EndingAction = Exclude<CloseAction, 'claim'> | 'delete';

/** How long a closed post keeps showing. */
export const CLOSED_SHOWN_MS = 24 * 60 * 60 * 1000;

/** The ending that counts as success for this kind of post, if it has one. */
export function mainEnding(template: PostTemplate): 'answered' | 'all_clear' | null {
  if (template === 'ask' || template === 'recommend') return 'answered';
  return template === 'heads_up' ? 'all_clear' : null;
}

/** The answer that makes a member someone the poster can pick, on posts that take a pick. */
export const PICK_KINDS: Partial<Record<PostTemplate, ResponseKind>> = { free_lend: 'want', sitter_swap: 'help', found_dog: 'mine' };

/** The ending a pick leads to on this kind of post, if it takes a pick. */
export function pickEnding(template: PostTemplate): PickEnding | null {
  if (template === 'free_lend') return 'gifted';
  if (template === 'sitter_swap') return 'sorted';
  return template === 'found_dog' ? 'reunited' : null;
}

/** The poster's main button while nobody is picked. */
export function pickLabel(template: PostTemplate): string {
  if (template === 'sitter_swap') return 'Pick a sitter swap';
  return template === 'found_dog' ? 'Pick the owner' : 'Pick who gets it';
}

/** The outcome of closing a post this way, or null when it doesn't fit the post.
 *  A pick ending also needs a live pick, which the server checks. */
export function closeOutcome(template: PostTemplate, action: CloseAction): PostOutcome | null {
  if (action === 'close' || action === 'claim') return 'closed';
  if (action === 'cancel') return template === 'walk_buddy' ? 'cancelled' : null;
  if (action === 'gifted' || action === 'sorted' || action === 'reunited') return pickEnding(template) === action ? action : null;
  return mainEnding(template) === action ? action : null;
}

export function outcomeLine(outcome: PostOutcome, giftedName?: string): string {
  switch (outcome) {
    case 'answered': return 'Answered';
    case 'all_clear': return 'All clear';
    case 'cancelled': return 'Cancelled';
    case 'gifted': return giftedName ? `Gifted to ${giftedName}` : 'Gifted';
    case 'sorted': return 'Sorted';
    case 'reunited': return 'Reunited';
    default: return 'Closed'; // also an outcome this build doesn't know
  }
}

/** A closed post's outcome line; names the gifted dog unless that member is blocked. */
export function postOutcomeLine(post: CityPost, blocked: ReadonlySet<string>): string {
  const to = post.giftedTo;
  return outcomeLine(post.outcome ?? 'closed', to && !blocked.has(to.uid) ? to.dogName : undefined);
}

/** The endings offered besides the main one. */
export function moreEndings(template: PostTemplate): EndingAction[] {
  return template === 'walk_buddy' ? ['close', 'cancel', 'delete'] : ['close', 'delete'];
}

/** Button and confirm-dialog copy; the dialog's other button is "Not now". */
export const ENDINGS: Record<EndingAction, { label: string; title: string; body: string; confirm: string }> = {
  answered: { label: 'Got my answer', title: 'Got your answer?', body: 'It leaves the Neighbarkhood. You’ll find it in Past Barks for 30 days.', confirm: 'Close it' },
  all_clear: { label: 'All clear', title: 'All clear?', body: 'It leaves the Neighbarkhood. You’ll find it in Past Barks for 30 days.', confirm: 'Close it' },
  close: { label: 'Close', title: 'Close this post?', body: 'It leaves the Neighbarkhood. You’ll find it in Past Barks for 30 days.', confirm: 'Close it' },
  cancel: { label: 'Cancel walk', title: 'Cancel this walk?', body: 'It leaves the Neighbarkhood. You’ll find it in Past Barks for 30 days. Everyone who’s in will be told.', confirm: 'Cancel walk' },
  gifted: { label: 'Mark as gifted', title: 'Mark as gifted?', body: 'It leaves the Neighbarkhood. You’ll find it in Past Barks for 30 days. Your chat turns read-only.', confirm: 'Close it' },
  sorted: { label: 'Sorted', title: 'All sorted?', body: 'It leaves the Neighbarkhood. You’ll find it in Past Barks for 30 days. Your chat turns read-only.', confirm: 'Close it' },
  reunited: { label: 'Reunited', title: 'Reunited?', body: 'It leaves the Neighbarkhood. You’ll find it in Past Barks for 30 days. Your chat turns read-only.', confirm: 'Close it' },
  delete: { label: 'Delete', title: 'Delete this post?', body: 'Its replies and any private chat go with it. This can’t be undone.', confirm: 'Delete' },
};

/** How long the author keeps an ended post in their Past list. */
export const PAST_KEPT_MS = 30 * 24 * 60 * 60 * 1000;

/** No longer shown to neighbors, and still in its author's Past list. */
export function isPastPost(post: { expiresAtMs: number; closedAtMs?: number }, nowMs: number): boolean {
  return !isPostShown(post, nowMs) && nowMs - post.expiresAtMs < PAST_KEPT_MS;
}

/** Whether a member may see this post: shown to neighbors, or their own past one. */
export function canSeePost(post: CityPost, uid: string, nowMs: number): boolean {
  return isPostShown(post, nowMs) || (post.authorUid === uid && isPastPost(post, nowMs));
}

/** A member's own posts: those still shown to neighbors, newest activity first,
 *  and Past ones, latest ending first. A post read twice keeps its first copy. */
export function splitOwnPosts(posts: CityPost[], nowMs: number): { posts: CityPost[]; past: CityPost[] } {
  const unique = posts.filter((p, i) => p.template in POST_TEMPLATES && posts.findIndex((q) => q.id === p.id) === i);
  return {
    posts: unique.filter((p) => isPostShown(p, nowMs)).sort((a, b) => b.activityAtMs - a.activityAtMs),
    past: unique.filter((p) => isPastPost(p, nowMs)).sort((a, b) => b.expiresAtMs - a.expiresAtMs),
  };
}

/** The stored fields of a post as it moves to cityPastPosts/: no meeting place or
 *  walk time, nor the day and time a walk without a note got as its text. */
export function pastPostData(data: Record<string, unknown>): Record<string, unknown> {
  const { startsAtMs: _s, localDate, localTime, ...rest } = data;
  const timeOnly = typeof localDate === 'string' && typeof localTime === 'string'
    && data.text === walkDayTime(localDate, localTime);
  return { ...rest, place: '', ...(timeOnly ? { text: '' } : {}), past: true };
}

/** How a post looks in Past Barks, from the moment it ends: as it will be once it
 *  has moved to cityPastPosts/. `past` stays as read, since it says where replies live. */
export function asPastView(post: CityPost): CityPost {
  return { ...(pastPostData({ ...post }) as unknown as CityPost), past: post.past };
}

/** Live, or closed less than a day ago. */
export function isPostShown(post: { expiresAtMs: number; closedAtMs?: number }, nowMs: number): boolean {
  return post.closedAtMs ? nowMs - post.closedAtMs < CLOSED_SHOWN_MS : isPostLive(post, nowMs);
}

// ── Replies ────────────────────────────────────────────────────────────────────

export const QUICK_REPLIES = ['On my way', 'Running late', 'Next time!'] as const;

/** Shape check only, like validatePostFields. */
export function validateReply(text: unknown): { ok: true; value: string } | { ok: false; message: string } {
  const value = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  if (!value) return { ok: false, message: 'Write a few words first.' };
  if (value.length > CITY_FEED_LIMITS.maxTextLength) {
    return { ok: false, message: `Keep it to ${CITY_FEED_LIMITS.maxTextLength} characters.` };
  }
  return { ok: true, value };
}

export function replyGate(input: {
  expiresAtMs: number; closedAtMs: number; claimed: boolean; nowMs: number; profileComplete: boolean; blocked: boolean;
}): { ok: true } | { ok: false; message: string } {
  // Blocked either way: the message must not reveal who blocked whom.
  if (input.blocked) return { ok: false, message: 'You can’t reply to this post.' };
  if (input.closedAtMs > 0 || input.claimed) return { ok: false, message: 'This post has ended.' };
  if (!isPostLive(input, input.nowMs)) return { ok: false, message: 'This post has expired.' };
  if (!input.profileComplete) return { ok: false, message: 'Finish your dog’s profile to reply.' };
  return { ok: true };
}

/** A card's button that opens a post's replies. The stored count includes replies
 *  hidden by a block, so with blocks no number is named. */
export function replyButtonLabel(count: number, hasBlocks: boolean, ended: boolean): string {
  if (count > 0 && !hasBlocks) return `${count} ${count === 1 ? 'reply' : 'replies'}`;
  return ended ? 'See replies' : 'Reply';
}

// ── One-tap answers ────────────────────────────────────────────────────────────

export type ResponseKind = 'in' | 'want' | 'help' | 'same' | 'seen' | 'all_clear' | 'mine' | 'cheer';
/** Who may see who answered: everyone, only the post's author, or nobody. */
export type ResponseVisibility = 'everyone' | 'author' | 'none';
export type ResponseCounts = Partial<Record<ResponseKind, number>>;

export const POST_RESPONSES: Record<PostTemplate, ReadonlyArray<{ kind: ResponseKind; label: string; visibility: ResponseVisibility }>> = {
  ask: [{ kind: 'same', label: 'Me too', visibility: 'none' }],
  recommend: [],
  free_lend: [{ kind: 'want', label: 'I\'d like it', visibility: 'author' }],
  walk_buddy: [{ kind: 'in', label: 'I\'m in', visibility: 'everyone' }],
  // Older posts may still hold 'seen' answers; with no entry here they show nowhere.
  found_dog: [{ kind: 'mine', label: 'Might be mine', visibility: 'author' }],
  heads_up: [
    { kind: 'seen', label: 'Saw it too', visibility: 'none' },
    { kind: 'all_clear', label: 'All clear now', visibility: 'none' },
  ],
  sitter_swap: [{ kind: 'help', label: 'I can help', visibility: 'author' }],
};

/** A claimed post takes no new one-taps, nor does one with a standing pick,
 *  except Found a Dog: the real owner must still be able to speak up. */
export function takesNoAnswers(post: { template: PostTemplate; claimed: boolean; pickedAtMs: number }): boolean {
  return post.claimed || (post.pickedAtMs > 0 && post.template !== 'found_dog');
}

/** Whether this member may give this answer to this post, and who will see it. */
export function responseGate(input: {
  template: PostTemplate; kind: ResponseKind; authorUid: string; uid: string; pickedAtMs: number;
  expiresAtMs: number; closedAtMs: number; claimed: boolean; nowMs: number; profileComplete: boolean; blocked: boolean;
}): { ok: true; visibility: ResponseVisibility } | { ok: false; message: string } {
  if (input.uid === input.authorUid) return { ok: false, message: 'This is your own post.' };
  // Blocked either way: the message must not reveal who blocked whom.
  if (input.blocked) return { ok: false, message: 'You can’t answer this post.' };
  // Cheer is the one answer a closed post takes, so it isn't listed in POST_RESPONSES.
  const unfinished = { ok: false as const, message: 'Finish your dog’s profile to answer posts.' };
  if (input.kind === 'cheer') {
    if (!(input.closedAtMs > 0 && isPostShown(input, input.nowMs))) return { ok: false, message: 'You can cheer once a post has ended.' };
    return input.profileComplete ? { ok: true, visibility: 'none' } : unfinished;
  }
  if (input.closedAtMs > 0) return { ok: false, message: 'This post has ended.' };
  if (!isPostLive(input, input.nowMs)) return { ok: false, message: 'This post has expired.' };
  if (takesNoAnswers(input)) return { ok: false, message: 'This one is already taken care of.' };
  if (!input.profileComplete) return unfinished;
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

/** The answers a card offers: `pink` sits in the button bar; a post with two kinds
 *  of answer (Heads Up) puts them on a `row` of their own above it. */
export function cardAnswers(input: {
  post: { template: PostTemplate; claimed: boolean; pickedAtMs: number; closedAtMs: number };
  own: boolean; past: boolean; mine: ResponseKind | null;
}): { row: ResponseKind[]; pink: ResponseKind | null } {
  const { post, own, past, mine } = input;
  if (own) return { row: [], pink: null };
  if (post.closedAtMs > 0) return { row: [], pink: 'cheer' };
  const all = past ? [] : POST_RESPONSES[post.template] ?? [];
  // An answer this kind of post no longer takes (Found a Dog's 'seen'): only offer to remove it,
  // so the tap meant for it can't turn into a different claim.
  if (!past && mine && mine !== 'cheer' && !all.some((o) => o.kind === mine)) return { row: [], pink: mine };
  // Where new answers are refused, yours can still be removed.
  const kinds = all.filter((o) => !takesNoAnswers(post) || mine === o.kind).map((o) => o.kind);
  return all.length > 1 ? { row: kinds, pink: null } : { row: [], pink: kinds[0] ?? null };
}

/** A one-tap button's label: "Yes please" answers a Sitter Swap offer. Empty for
 *  an answer this kind of post no longer takes. */
export function responseLabel(post: Pick<CityPost, 'template' | 'swap'>, kind: ResponseKind): string {
  if (kind === 'cheer') return 'Cheer';
  if (post.template === 'sitter_swap' && post.swap === 'offer' && kind === 'help') return 'Yes please';
  return POST_RESPONSES[post.template]?.find((r) => r.kind === kind)?.label ?? '';
}

/** The summary under a post, or null when nobody has given that answer. Dog
 *  names are only used for 'in', the one answer everyone may see. */
export function responseLine(kind: ResponseKind, count: number, names: string[], swap?: SitterSwap): string | null {
  if (count <= 0) return null;
  const one = count === 1;
  if (kind === 'help' && swap === 'offer') return `${count} ${one ? 'neighbor says' : 'neighbors say'} yes please`;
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
    case 'cheer': return `${count} ${one ? 'cheer' : 'cheers'}`;
  }
}

// ── Client reads ───────────────────────────────────────────────────────────────

export interface LastReply { id: string; uid: string; dogName: string; text: string; createdAtMs: number }
export type CityReply = LastReply;

/** A cityPosts/{postId}/cityReplies/ document, or a post's lastReply. */
export function toCityReply(id: string, data: Record<string, unknown>): CityReply {
  return {
    id,
    uid: String(data.uid ?? ''),
    dogName: String(data.dogName || 'A dog'),
    text: String(data.text ?? ''),
    createdAtMs: Number(data.createdAtMs ?? 0),
  };
}

export interface CityPost {
  id: string; authorUid: string; authorDogName: string; template: PostTemplate;
  text: string; place: string; claimed: boolean; category?: RecommendCategory;
  createdAtMs: number; expiresAtMs: number; responseCounts: ResponseCounts;
  /** Last post, reply or close. */
  activityAtMs: number;
  /** Last one-tap answer; 0 when none. */
  answeredAtMs: number;
  /** 0 while open. */
  closedAtMs: number;
  outcome?: PostOutcome; replyCount: number; lastReply?: LastReply;
  /** When the poster last picked someone; 0 when no pick stands. The post never names who. */
  pickedAtMs: number;
  chatId?: string;
  /** Set only when the post closes as gifted, which is public by design. */
  giftedTo?: { uid: string; dogName: string };
  /** A walk's start; 0 on other posts and older builds' walks. */
  startsAtMs: number;
  localDate?: string;
  localTime?: string;
  swap?: SitterSwap;
  photoUrl?: string;
  /** A Sniff Spots request made by askPlaceRec; it doesn't count toward the live-post limit. */
  fromAsk: boolean;
  /** Read from cityPastPosts/, which only its author can see. */
  past?: boolean;
}

/** A cityPosts/ document as read by the apps; older posts lack some fields. */
export function toCityPost(id: string, data: Record<string, unknown>): CityPost {
  const lastReply = data.lastReply as Record<string, unknown> | null | undefined;
  const giftedTo = data.giftedTo as Record<string, unknown> | null | undefined;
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
    activityAtMs: Number(data.activityAtMs ?? data.createdAtMs ?? 0),
    answeredAtMs: Number(data.answeredAtMs ?? 0),
    closedAtMs: Number(data.closedAtMs ?? 0),
    ...(typeof data.outcome === 'string' ? { outcome: data.outcome as PostOutcome } : {}),
    replyCount: Number(data.replyCount ?? 0),
    ...(lastReply ? { lastReply: toCityReply(String(lastReply.id ?? ''), lastReply) } : {}),
    pickedAtMs: Number(data.pickedAtMs ?? 0),
    ...(typeof data.chatId === 'string' ? { chatId: data.chatId } : {}),
    ...(giftedTo && typeof giftedTo.uid === 'string' && typeof giftedTo.dogName === 'string'
      ? { giftedTo: { uid: giftedTo.uid, dogName: giftedTo.dogName } } : {}),
    startsAtMs: typeof data.startsAtMs === 'number' ? data.startsAtMs : 0,
    ...(typeof data.localDate === 'string' ? { localDate: data.localDate } : {}),
    ...(typeof data.localTime === 'string' ? { localTime: data.localTime } : {}),
    ...(isSitterSwap(data.swap) ? { swap: data.swap } : {}),
    ...(typeof data.photoUrl === 'string' ? { photoUrl: data.photoUrl } : {}),
    fromAsk: data.fromAsk === true,
    ...(data.past === true ? { past: true } : {}),
  };
}

/** Whether a post counts toward the live-post limit: Sniff Spots requests don't. */
export function countsTowardLimit(post: { fromAsk?: boolean }): boolean {
  return post.fromAsk !== true;
}

// ── Walk times ─────────────────────────────────────────────────────────────────

/** When a walk starts, or when it was posted for older builds' walks. */
export function walkStartMs(post: CityPost): number {
  return post.startsAtMs || post.createdAtMs;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' in the device's time zone. */
export function localDateOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function nextLocalDate(ms: number): string {
  const d = new Date(ms);
  return localDateOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12).getTime());
}

/** '17:30' as '5:30 PM'; '' when malformed. */
export function clockLabel(localTime: string): string {
  const m = LOCAL_TIME.exec(localTime);
  if (!m) return '';
  const hours = Number(m[1]);
  return `${hours % 12 || 12}:${m[2]} ${hours < 12 ? 'AM' : 'PM'}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** 'Sat 9:00 AM' from a wall-clock day and time; '' when either is malformed. The
 *  server stores it as the text of a walk posted without a note, so older builds show when. */
export function walkDayTime(localDate: string, localTime: string): string {
  const time = clockLabel(localTime);
  if (!time || !LOCAL_DATE.test(localDate)) return '';
  const [y, mo, d] = localDate.split('-').map(Number);
  return `${WEEKDAYS[new Date(y, mo - 1, d).getDay()]} ${time}`;
}

/** "Today 5:30 PM", "Tomorrow 8:00 AM" or "Sat 9:00 AM"; '' for a walk without a start. */
export function walkWhen(post: CityPost, nowMs: number): string {
  const time = clockLabel(post.localTime ?? '');
  const date = post.localDate ?? '';
  if (!post.startsAtMs || !time || !LOCAL_DATE.test(date)) return '';
  if (date === localDateOf(nowMs)) return `Today ${time}`;
  if (date === nextLocalDate(nowMs)) return `Tomorrow ${time}`;
  return walkDayTime(date, post.localTime ?? '');
}

/** A compact card's line: "Today 5:00 PM · Zilker Park — bring water". Either half may be missing. */
export function briefLine(when: string, place: string, note: string): string {
  return [when && place ? `${when} · ${place}` : when, note].filter(Boolean).join(' — ');
}

/** The heading a walk lists under; one already started (an earlier day) is Today. */
export function walkGroup(post: CityPost, nowMs: number): 'Today' | 'Tomorrow' | 'This week' {
  const date = post.startsAtMs && post.localDate && LOCAL_DATE.test(post.localDate) ? post.localDate : localDateOf(walkStartMs(post));
  if (date <= localDateOf(nowMs)) return 'Today';
  return date === nextLocalDate(nowMs) ? 'Tomorrow' : 'This week';
}

/** Recommendation requests belonged to Sniff Spots; the Neighbarkhood no longer shows them. */
export function isNeighbarkhoodPost(post: { template: PostTemplate }): boolean {
  return post.template !== 'recommend';
}

export function visiblePosts(posts: CityPost[], blocked: ReadonlySet<string>, nowMs: number): CityPost[] {
  return posts.filter((p) => isNeighbarkhoodPost(p) && isPostShown(p, nowMs) && !blocked.has(p.authorUid));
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
  /** `places` (Sniff Spots only): places plus new spots in the city. */
  byTemplate: Record<PostTemplate, { count: number; newCount: number; newest?: CityPost; places?: number }>;
};

/** Tile counts without the live posts of blocked authors, which count queries can't leave out. */
export function subtractBlocked(
  counts: CategoryCounts, blockedPosts: CityPost[], seen: Partial<Record<PostTemplate, number>>, nowMs: number,
): CategoryCounts {
  let all = counts.all;
  const byTemplate = { ...counts.byTemplate };
  for (const post of blockedPosts) {
    const tile = byTemplate[post.template];
    if (!tile || !isPostLive(post, nowMs)) continue;
    all = Math.max(0, all - 1);
    const count = Math.max(0, tile.count - 1);
    const unseen = post.createdAtMs > (seen[post.template] ?? 0) ? 1 : 0;
    byTemplate[post.template] = { ...tile, count, newCount: Math.max(0, Math.min(count, tile.newCount - unseen)) };
  }
  return { all, byTemplate };
}

/** The member's own posts are never new to them: takes their unseen live posts off the new counts. */
export function subtractOwnUnseen(
  counts: CategoryCounts, ownPosts: CityPost[], seen: Partial<Record<PostTemplate, number>>, nowMs: number,
): CategoryCounts {
  const byTemplate = { ...counts.byTemplate };
  for (const post of ownPosts) {
    const tile = byTemplate[post.template];
    if (!tile || !isPostLive(post, nowMs) || post.createdAtMs <= (seen[post.template] ?? 0)) continue;
    byTemplate[post.template] = { ...tile, newCount: Math.max(0, tile.newCount - 1) };
  }
  return { ...counts, byTemplate };
}

// ── Activity and Mine ──────────────────────────────────────────────────────────

type ActivityKind = 'posted' | 'replied' | 'closed';

/** The newest thing that happened to a post, or null when a blocked member did it. */
export function latestActivity(post: CityPost, blocked: ReadonlySet<string>):
  { kind: ActivityKind; actorUid: string; actorName: string; text: string } | null {
  const reply = post.lastReply;
  const byAuthor = { actorUid: post.authorUid, actorName: post.authorDogName };
  const latest = post.closedAtMs > 0 && post.closedAtMs >= post.activityAtMs
    ? { kind: 'closed' as const, ...byAuthor, text: postOutcomeLine(post, blocked) }
    : reply && reply.createdAtMs >= post.activityAtMs
      ? { kind: 'replied' as const, actorUid: reply.uid, actorName: reply.dogName, text: reply.text }
      : { kind: 'posted' as const, ...byAuthor, text: post.text };
  return blocked.has(latest.actorUid) ? null : latest;
}

export function activityLine(kind: ActivityKind, name: string): string {
  if (kind === 'closed') return `${name} closed it`;
  return `${name} ${kind}`;
}

/** Whether Mine marks a post new: someone else (not blocked) acted on it, or (for its author) answered it. */
export function isMineNew(post: CityPost, uid: string, seenAtMs: number, blocked: ReadonlySet<string>): boolean {
  const latest = latestActivity(post, blocked);
  return (post.activityAtMs > seenAtMs && latest !== null && latest.actorUid !== uid)
    || (post.authorUid === uid && post.answeredAtMs > seenAtMs);
}

/** The poster's card waits on a pick: a post that takes one, open and live, with no pick and someone asking. */
export function pickWaiting(post: CityPost, nowMs: number): boolean {
  const kind = PICK_KINDS[post.template];
  return !!kind && post.closedAtMs === 0 && !post.claimed && isPostLive(post, nowMs)
    && post.pickedAtMs === 0 && (post.responseCounts[kind] ?? 0) > 0;
}

export const PINNED_TEMPLATES: readonly PostTemplate[] = ['heads_up', 'found_dog'];
export const PINNED_SHOWN = 3;

/** The safety posts that top All, your own included: the newest live ones. */
export function pinnedSafety(posts: CityPost[], blocked: ReadonlySet<string>, nowMs: number): CityPost[] {
  return posts
    .filter((p) => PINNED_TEMPLATES.includes(p.template) && p.closedAtMs === 0 && isPostLive(p, nowMs)
      && !blocked.has(p.authorUid))
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, PINNED_SHOWN);
}

/** Your posts in My Barks: waiting for a pick, then with something new, then newest. */
export function orderOwnPosts(posts: CityPost[], newIds: ReadonlySet<string>, nowMs: number): CityPost[] {
  const rank = (p: CityPost) => (pickWaiting(p, nowMs) ? 0 : newIds.has(p.id) ? 1 : 2);
  return [...posts].sort((a, b) => rank(a) - rank(b) || b.createdAtMs - a.createdAtMs);
}

export type MenuAction = EndingAction | 'repick' | 'report';

/** A card's one visible next step for its author, and what goes behind ⋯. */
export function cardActions(input: { post: CityPost; own: boolean; past: boolean; picked: boolean }):
{ next: 'chat' | 'pick' | EndingAction | null; more: MenuAction[] } {
  const { post, own, past, picked } = input;
  if (!own) return { next: null, more: ['report'] };
  if (past || post.closedAtMs > 0) return { next: null, more: ['delete'] };
  const main = mainEnding(post.template);
  const ending = pickEnding(post.template);
  const next = picked ? 'chat' : ending && !post.chatId ? 'pick' : main;
  const all: Array<MenuAction | null> = [main, post.chatId ? ending : null, post.chatId && ending ? 'repick' : null, ...moreEndings(post.template)];
  return { next, more: [...new Set(all.filter((a): a is MenuAction => !!a && a !== next))] };
}

/** The pick dialog's copy; its other button is "Not now". */
export function pickConfirm(name: string, previousName: string | null): { title: string; body: string; confirm: string } {
  return {
    title: `Pick ${name}?`,
    body: previousName
      ? `Your chat with ${previousName} closes, and a new one opens with ${name}’s human.`
      : 'A private chat opens with their human. Everyone else sees the post as claimed, without a name.',
    confirm: 'Pick',
  };
}

/** `posts` with saves applied: each changed post replaced, or dropped when null. */
export function applyPostChanges(posts: CityPost[], changes: ReadonlyMap<string, CityPost | null>): CityPost[] {
  return posts.flatMap((p) => {
    const next = changes.has(p.id) ? changes.get(p.id) : p;
    return next ? [next] : [];
  });
}

/** A list's order. Outside All, closed posts go last; Ask puts unanswered live posts first;
 *  Up for Grabs puts claimed or picked posts after available ones; walks go soonest first. */
export function sortForList(template: PostTemplate | 'all', posts: CityPost[], nowMs: number): CityPost[] {
  const byActivity = template === 'all' || template === 'ask';
  const rank = (p: CityPost) => {
    if (template === 'all') return 0;
    if (p.closedAtMs > 0) return 3;
    if (template === 'free_lend' && (p.claimed || p.pickedAtMs > 0)) return 2;
    return template === 'ask' && p.replyCount === 0 && isPostLive(p, nowMs) ? 0 : 1;
  };
  const order = (a: CityPost, b: CityPost) => {
    if (template === 'walk_buddy') return walkStartMs(a) - walkStartMs(b);
    return byActivity ? b.activityAtMs - a.activityAtMs : b.createdAtMs - a.createdAtMs;
  };
  return [...posts].sort((a, b) => rank(a) - rank(b) || order(a, b));
}

// ── Private chats ──────────────────────────────────────────────────────────────

export interface ChatMessage { id: string; uid: string; dogName: string; text: string; createdAtMs: number }

export interface CityChat {
  id: string; postId: string; template: PostTemplate; postText: string;
  posterUid: string; posterDogName: string; pickedUid: string; pickedDogName: string; memberUids: string[];
  pickedAtMs: number; expiresAtMs: number; postExpiresAtMs: number;
  /** 0 while open. */
  endedAtMs: number; endedReason?: 'repicked' | 'closed'; lastMessage?: ChatMessage;
}

export const CHAT_TIP = 'Meeting up? Choose somewhere public, like a park or a coffee shop, and go in daylight.';

/** A cityChats/{chatId}/messages/ document, or a chat's lastMessage. */
export function toChatMessage(id: string, data: Record<string, unknown>): ChatMessage {
  return toCityReply(id, data);
}

/** A cityChats/ document as read by the apps. */
export function toCityChat(id: string, data: Record<string, unknown>): CityChat {
  const last = data.lastMessage as Record<string, unknown> | null | undefined;
  const reason = data.endedReason;
  return {
    id,
    postId: String(data.postId ?? ''),
    template: data.template as PostTemplate,
    postText: String(data.postText ?? ''),
    posterUid: String(data.posterUid ?? ''),
    posterDogName: String(data.posterDogName || 'A dog'),
    pickedUid: String(data.pickedUid ?? ''),
    pickedDogName: String(data.pickedDogName || 'A dog'),
    memberUids: Array.isArray(data.memberUids) ? data.memberUids.map(String) : [],
    pickedAtMs: Number(data.pickedAtMs ?? 0),
    expiresAtMs: Number(data.expiresAtMs ?? 0),
    postExpiresAtMs: Number(data.postExpiresAtMs ?? 0),
    endedAtMs: Number(data.endedAtMs ?? 0),
    ...(reason === 'repicked' || reason === 'closed' ? { endedReason: reason } : {}),
    ...(last ? { lastMessage: toChatMessage(String(last.id ?? ''), last) } : {}),
  };
}

/** Shape check only, like validateReply. */
export function validateChatMessage(text: unknown): { ok: true; value: string } | { ok: false; message: string } {
  const value = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  if (!value) return { ok: false, message: 'Write a few words first.' };
  if (value.length > CITY_FEED_LIMITS.maxChatTextLength) {
    return { ok: false, message: `Keep it to ${CITY_FEED_LIMITS.maxChatTextLength} characters.` };
  }
  return { ok: true, value };
}

/** Not ended, and neither the post nor the chat has expired. */
export function isChatOpen(chat: CityChat, nowMs: number): boolean {
  return chat.endedAtMs === 0 && chat.postExpiresAtMs > nowMs && chat.expiresAtMs > nowMs;
}

export function chatGate(input: { chat: CityChat; uid: string; nowMs: number; blocked: boolean }):
  { ok: true } | { ok: false; message: string } {
  if (!input.chat.memberUids.includes(input.uid)) return { ok: false, message: 'This chat isn’t yours.' };
  if (input.blocked) return { ok: false, message: 'You can’t message this member.' };
  if (!isChatOpen(input.chat, input.nowMs)) return { ok: false, message: 'This chat is closed.' };
  return { ok: true };
}

/** Why a chat is read-only, or null while it's open. */
export function chatClosedLine(chat: CityChat, uid: string, nowMs: number): string | null {
  if (isChatOpen(chat, nowMs)) return null;
  if (chat.endedReason === 'repicked') {
    return uid === chat.posterUid
      ? 'You picked someone else, so this chat is closed.'
      : 'The poster picked someone else, so this chat is closed.';
  }
  return 'This post has ended, so the chat is read-only.';
}

/** The other member of the chat. */
export function chatOther(chat: CityChat, uid: string): { uid: string; dogName: string } {
  return uid === chat.posterUid
    ? { uid: chat.pickedUid, dogName: chat.pickedDogName }
    : { uid: chat.posterUid, dogName: chat.posterDogName };
}

/** Whether Mine marks a chat new: the other member wrote since `seenAtMs`, or (for the picked member) the pick itself. */
export function isChatNew(chat: CityChat, uid: string, seenAtMs: number): boolean {
  const last = chat.lastMessage;
  if (last) return last.uid !== uid && last.createdAtMs > seenAtMs;
  return uid === chat.pickedUid && chat.pickedAtMs > seenAtMs;
}

// ── Updates ──

export interface CityAnswer { uid: string; kind: ResponseKind; createdAtMs: number }
/** What you've done on someone else's post; times are 0 for never. */
export interface JoinedActivity { kind: ResponseKind | null; answeredAtMs: number; repliedAtMs: number }
export interface JoinedPost extends JoinedActivity { post: CityPost }

export type UpdateKind = 'reply_yours' | 'answers' | 'picked' | 'message' | 'reply_joined';
export interface UpdateRow {
  key: string; kind: UpdateKind; template: PostTemplate; text: string; atMs: number; unread: boolean;
  /** Someone is waiting for your pick: stays unread until you pick. */
  waiting: boolean;
  /** Which one is set says what the row opens. */
  postId?: string; chatId?: string;
}

/** Your answers and replies, one entry per post. A cheer is not joining in. */
export function joinedActivity(
  answers: Array<{ postId: string; kind: ResponseKind; createdAtMs: number }>,
  replies: Array<{ postId: string; createdAtMs: number }>,
): Map<string, JoinedActivity> {
  const out = new Map<string, JoinedActivity>();
  const entry = (postId: string): JoinedActivity => {
    const found = out.get(postId) ?? { kind: null, answeredAtMs: 0, repliedAtMs: 0 };
    out.set(postId, found);
    return found;
  };
  for (const a of answers) {
    if (a.kind !== 'cheer') Object.assign(entry(a.postId), { kind: a.kind, answeredAtMs: a.createdAtMs });
  }
  for (const r of replies) {
    const e = entry(r.postId);
    e.repliedAtMs = Math.max(e.repliedAtMs, r.createdAtMs);
  }
  return out;
}

function answersText(post: CityPost, n: number): string {
  const s = n === 1 ? '' : 's';
  const neighbors = `${n} neighbor${s}`;
  if (post.template === 'free_lend') return `${n} dog${s} would like it`;
  if (post.template === 'walk_buddy') return `${neighbors} in for your walk`;
  if (post.template === 'found_dog') return `${neighbors} answered about the dog you found`;
  if (post.swap === 'offer') return `${neighbors} ${n === 1 ? 'says' : 'say'} yes please`;
  return `${neighbors} offered to sit ${post.authorDogName}`;
}

/** When this device last opened each post or chat, by its id. */
export type SeenMap = Record<string, number>;
const SEEN_KEPT_MS = 60 * 24 * 60 * 60 * 1000; // longer than any post or chat lasts

export function markSeen(seen: SeenMap, id: string, nowMs: number): SeenMap {
  return {
    ...Object.fromEntries(Object.entries(seen).filter(([, at]) => nowMs - at <= SEEN_KEPT_MS)),
    [id]: Math.max(nowMs, seen[id] ?? 0),
  };
}

/** How far a post was read: when its replies were asked for, or the newest one
 *  shown if the server's clock is ahead. A reply that came later was never seen. */
export function readUpTo(startedAtMs: number, shownAtMs: number[]): number {
  return Math.max(startedAtMs, ...shownAtMs);
}

/** What "New" lists and "My Barks" counts: unread rows, one per post or chat
 *  (the one waiting for a pick, else the newest), waiting ones first. */
export function newLines(rows: UpdateRow[]): UpdateRow[] {
  const lines = new Map<string, UpdateRow>();
  for (const row of rows.filter((r) => r.unread)) {
    const id = row.postId ?? row.chatId ?? row.key;
    const kept = lines.get(id);
    if (!kept || (row.waiting && !kept.waiting) || (row.waiting === kept.waiting && row.atMs > kept.atMs)) lines.set(id, row);
  }
  return [...lines.values()].sort((a, b) => Number(b.waiting) - Number(a.waiting) || b.atMs - a.atMs);
}

/** The Updates list, newest first. Only the latest reply or message is looked
 *  at: if a blocked member wrote it, there is no row. */
export function updateRows(input: {
  uid: string;
  /** Your own posts. */
  posts: CityPost[];
  answers: ReadonlyMap<string, CityAnswer[]>;
  joined: JoinedPost[];
  chats: CityChat[];
  blocked: ReadonlySet<string>;
  /** Anything up to here counts as read: when Updates was last opened, before per-post times. */
  seenAtMs: number;
  seen: SeenMap;
  nowMs: number;
}): UpdateRow[] {
  const { uid, blocked, seenAtMs, seen, nowMs } = input;
  const rows: UpdateRow[] = [];
  const add = (kind: UpdateKind, template: PostTemplate, target: { postId: string } | { chatId: string },
    text: string, atMs: number, waiting = false) => {
    const id = 'postId' in target ? target.postId : target.chatId;
    rows.push({ key: `${kind}:${id}`, kind, template, text, atMs, waiting, unread: waiting || atMs > Math.max(seenAtMs, seen[id] ?? 0), ...target });
  };
  const shown = (p: CityPost) => p.closedAtMs === 0 && isPostLive(p, nowMs) && !blocked.has(p.authorUid);
  const theirs = (m: { uid: string } | undefined) => !!m && m.uid !== uid && !blocked.has(m.uid);

  for (const post of input.posts.filter(shown)) {
    const reply = post.lastReply;
    if (reply && theirs(reply)) {
      add('reply_yours', post.template, { postId: post.id }, `${reply.dogName} replied to your post`, reply.createdAtMs);
    }
    const seeable = new Set(POST_RESPONSES[post.template].filter((r) => r.visibility !== 'none').map((r) => r.kind));
    const answers = (input.answers.get(post.id) ?? []).filter((a) => seeable.has(a.kind) && theirs(a));
    const count = new Set(answers.map((a) => a.uid)).size;
    if (count > 0) {
      // The stored counts include blocked members; wait only for an answer this member can see.
      const waiting = pickWaiting(post, nowMs) && answers.some((a) => a.kind === PICK_KINDS[post.template]);
      add('answers', post.template, { postId: post.id },
        `${answersText(post, count)}${waiting ? ' · Pick waiting' : ''}`,
        Math.max(...answers.map((a) => a.createdAtMs)), waiting);
    }
  }

  for (const { post, answeredAtMs, repliedAtMs } of input.joined) {
    const reply = post.lastReply;
    if (!shown(post) || !reply || !theirs(reply) || reply.createdAtMs <= Math.max(answeredAtMs, repliedAtMs)) continue;
    add('reply_joined', post.template, { postId: post.id },
      `${reply.dogName} ${repliedAtMs > 0 ? 'replied after you' : 'replied on a post you answered'}`, reply.createdAtMs);
  }

  for (const chat of input.chats) {
    const other = chatOther(chat, uid);
    if (blocked.has(other.uid)) continue;
    const last = chat.lastMessage;
    if (last) {
      if (theirs(last) && chat.expiresAtMs > nowMs) {
        add('message', chat.template, { chatId: chat.id }, `New message from ${other.dogName}`, last.createdAtMs);
      }
    } else if (chat.pickedUid === uid && isChatOpen(chat, nowMs)) {
      add('picked', chat.template, { chatId: chat.id }, `You were picked by ${other.dogName}`, chat.pickedAtMs);
    }
  }

  return rows.sort((a, b) => b.atMs - a.atMs);
}

const EMPTY_TILE: Record<PostTemplate, string> = {
  walk_buddy: 'Plan the first walk',
  free_lend: 'Give the first thing',
  recommend: 'Ask the first one',
  sitter_swap: 'Start a swap',
  ask: 'Ask the first one',
  heads_up: 'All quiet',
  found_dog: 'None right now',
};

/** `text` cut to `max` characters with "…", by code point, so an emoji is never cut in half. */
export function shorten(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text;
}

/** Whether a tile shows as empty (dashed): Sniff Spots also needs no places. */
export function isTileEmpty(template: PostTemplate, count: number, places?: number): boolean {
  return count <= 0 && !(template === 'recommend' && (places ?? 0) > 0);
}

/** Spoken tile label. Some detail lines (next walk, place) replace "N new", so say the badge too. */
export function tileLabel(label: string, count: number | undefined, detail: string, newCount: number): string {
  if (count === undefined) return label;
  const fresh = `${newCount} new`;
  return [`${label}, ${count} ${count === 1 ? 'post' : 'posts'}`, detail, newCount > 0 && detail !== fresh && fresh].filter(Boolean).join(', ');
}

/** The line under a category tile. */
export function tileDetail(
  template: PostTemplate, count: number, newCount: number, newest?: CityPost, nowMs: number = Date.now(), places?: number,
): string {
  if (isTileEmpty(template, count, places)) return EMPTY_TILE[template];
  if (template === 'recommend' && places !== undefined) {
    return `${places} ${places === 1 ? 'place' : 'places'} · ${count} asking`;
  }
  const when = newest && template === 'walk_buddy' ? walkWhen(newest, nowMs) : '';
  if (when) return `Next: ${when}`;
  if (newest && template === 'heads_up') return shorten(newest.text, 28);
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

// ── Grid filters ───────────────────────────────────────────────────────────────

export type FeedFilter = 'all' | 'mine' | Exclude<PostTemplate, 'recommend'>;

/** The Neighbarkhood tiles, four to a row. */
export const GRID_ORDER: readonly FeedFilter[] = ['all', 'walk_buddy', 'free_lend', 'sitter_swap', 'mine', 'ask', 'heads_up', 'found_dog'];

/** All's badge: only types that still have a tile, so every counted post can be cleared. */
export function gridNewTotal(counts: CategoryCounts | null): number {
  if (!counts) return 0;
  return GRID_ORDER.reduce((n, f) => (f === 'all' || f === 'mine' ? n : n + counts.byTemplate[f].newCount), 0);
}

export function filterTitle(filter: FeedFilter): string {
  if (filter === 'all') return 'All barks';
  return filter === 'mine' ? 'My Barks' : POST_TEMPLATES[filter].label;
}

export function isOpenPost(post: CityPost, nowMs: number): boolean {
  return post.closedAtMs === 0 && isPostLive(post, nowMs);
}

const newestPosted = (a: CityPost, b: CityPost) => b.createdAtMs - a.createdAtMs;

/** All: pinned safety posts, then every other open post, newest posted first. */
export function allFeed(posts: CityPost[], safety: CityPost[], blocked: ReadonlySet<string>, nowMs: number):
{ pinned: CityPost[]; rest: CityPost[] } {
  const pinned = pinnedSafety(safety, blocked, nowMs);
  const rest = posts
    .filter((p) => isOpenPost(p, nowMs) && !blocked.has(p.authorUid) && !pinned.some((q) => q.id === p.id))
    .sort(newestPosted);
  return { pinned, rest };
}

export interface FeedTab { id: string; label: string; posts: CityPost[] }

/** The tabs of Walkies (by day, soonest walk first) and Sitter Swap (newest first). Pass visible posts. */
export function feedTabs(template: 'walk_buddy' | 'sitter_swap', posts: CityPost[], nowMs: number): FeedTab[] {
  const open = posts.filter((p) => p.template === template && isOpenPost(p, nowMs));
  if (template === 'walk_buddy') {
    const sorted = [...open].sort((a, b) => walkStartMs(a) - walkStartMs(b));
    return (['Today', 'Tomorrow', 'This week'] as const).map((label) => ({
      id: label, label, posts: sorted.filter((p) => walkGroup(p, nowMs) === label),
    }));
  }
  const sorted = [...open].sort(newestPosted);
  // Posts from before the choice existed list as needing a sitter.
  return (['need', 'offer'] as const).map((id) => ({
    id, label: SITTER_SWAP_LABELS[id], posts: sorted.filter((p) => (p.swap === 'offer' ? 'offer' : 'need') === id),
  }));
}

/** The tab to open on: the first with anything in it, else the first. */
export function openingTab(tabs: ReadonlyArray<{ id: string; posts: unknown[] }>): string {
  return (tabs.find((t) => t.posts.length > 0) ?? tabs[0])?.id ?? '';
}

/** New lines (from newLines) per My Barks tab; Past Barks never has any. */
export function newByTab(lines: UpdateRow[]): { mine: number; rebarks: number; private: number } {
  const out = { mine: 0, rebarks: 0, private: 0 };
  for (const { kind } of lines) {
    if (kind === 'reply_yours' || kind === 'answers') out.mine += 1;
    else if (kind === 'reply_joined') out.rebarks += 1;
    else out.private += 1;
  }
  return out;
}
