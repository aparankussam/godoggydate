// shared/postCards.ts
// What a bark card and the lost-dog bar show: tag colors, the time left, which
// answer gets the button, the icon row and "⋯", and who may see a count.

import { isPostLive, POST_RESPONSES, responseLabel } from './cityFeed';
import type { CityPost, PostTemplate, ResponseCounts, ResponseKind } from './cityFeed';

export type TagTone = 'teal' | 'amber' | 'red' | 'purple' | 'blue' | 'pink';

export const TYPE_TONE: Record<PostTemplate, TagTone> = {
  walk_buddy: 'teal', heads_up: 'amber', found_dog: 'red', free_lend: 'purple', ask: 'blue', sitter_swap: 'pink', recommend: 'blue',
};

/** Tag background and text, the same on web and iPhone; each pair passes WCAG AA. */
export const TAG_COLORS: Record<TagTone | 'green', { bg: string; text: string }> = {
  teal: { bg: '#E1F5EE', text: '#085041' },
  amber: { bg: '#FAEEDA', text: '#633806' },
  red: { bg: '#FCEBEB', text: '#791F1F' },
  purple: { bg: '#EEEDFE', text: '#3C3489' },
  blue: { bg: '#E6F1FB', text: '#0C447C' },
  pink: { bg: '#FBEAF0', text: '#72243E' },
  green: { bg: '#EAF3DE', text: '#27500A' },
};

/** MaterialCommunityIcons names. */
export const REACTION_ICONS = {
  in: 'walk', same: 'hand-back-right', seen: 'eye', want: 'gift', mine: 'dog', help: 'home-heart',
  cheer: 'party-popper', all_clear: 'check-circle-outline',
} as const satisfies Record<ResponseKind, string>;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The time left on a live post's tag, or null once it has ended. */
export function tagTime(expiresAtMs: number, nowMs: number): string | null {
  if (!isPostLive({ expiresAtMs }, nowMs)) return null;
  const left = expiresAtMs - nowMs;
  if (left < HOUR) return `${Math.max(1, Math.floor(left / MINUTE))}m left`;
  if (left < 24 * HOUR) return `${Math.floor(left / HOUR)}h left`;
  return `${Math.floor(left / (24 * HOUR))}d left`;
}

/** Splits cardAnswers: one answer gets the labeled button, the rest go behind "⋯". */
export function splitAnswers(offered: { row: ResponseKind[]; pink: ResponseKind | null }): { primary: ResponseKind | null; menu: ResponseKind[] } {
  const primary = offered.pink ?? offered.row.find((k) => k !== 'all_clear') ?? null;
  return { primary, menu: offered.row.filter((k) => k !== primary) };
}

/** The answer the icon row shows: the one on offer, or for the owner the post's own. */
export function rowKind(post: { template: PostTemplate; closedAtMs: number }, own: boolean, primary: ResponseKind | null): ResponseKind | null {
  if (primary) return primary;
  if (!own) return null;
  return post.closedAtMs > 0 ? 'cheer' : POST_RESPONSES[post.template]?.[0]?.kind ?? null;
}

/** The number beside that icon, or null when there is none to show this viewer. */
export function rowCount(template: PostTemplate, kind: ResponseKind, own: boolean, counts: ResponseCounts): number | null {
  const option = POST_RESPONSES[template]?.find((r) => r.kind === kind);
  if (!option && kind !== 'cheer') return null; // an answer this type no longer takes
  return option?.visibility === 'author' && !own ? null : counts[kind] || null;
}

export function answerButtonText(post: Pick<CityPost, 'template' | 'swap'>, kind: ResponseKind, count: number): string {
  const label = responseLabel(post, kind) || 'Remove my answer';
  if (count > 0 && kind === 'in') return `${label} · ${count} ${count === 1 ? 'dog' : 'dogs'}`;
  if (count > 0 && kind === 'seen' && responseLabel(post, kind)) return `${label} · ${count}`;
  return label;
}

/** How long a lost-dog alert's siren moves. */
export const FRESH_ALERT_MS = 6 * HOUR;

export function isFreshAlert(createdMs: number, nowMs: number): boolean {
  return createdMs > 0 && nowMs - createdMs < FRESH_ALERT_MS;
}

/** Alerts that arrived while watching: none on the first load (`known` is null). */
export function liveArrivals(known: ReadonlySet<string> | null, ids: readonly string[]): string[] {
  return known ? ids.filter((id) => !known.has(id)) : [];
}
