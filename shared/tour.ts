// shared/tour.ts
// Wording for the first-run tour, shared by the website and the iPhone app.
// Each platform's AppTour walks these steps and really switches tabs.

export type TourTab = 'discover' | 'pack' | 'matches' | 'playroom' | 'profile';

/** The Pack screen's own views, as its `view` param names them. */
export type PackView = 'days' | 'feed' | 'spots';

export interface TourChip {
  view: PackView;
  label: string;
  body: string;
}

export interface TourStep {
  tab: TourTab;
  title: string;
  body: string;
  /** Tapping one flips the real screen to that view and shows its line. */
  chips?: readonly TourChip[];
}

const PACK_CHIPS: readonly TourChip[] = [
  { view: 'days', label: 'Pack Days', body: 'Open group playdates at a public place. Show up, meet the neighbors, and see which dogs yours clicks with.' },
  { view: 'feed', label: 'Neighbarkhood', body: 'Your local dog noticeboard: lost and found dogs, heads-ups, walk buddies and sitter swaps, posted by neighbors.' },
  { view: 'spots', label: 'Sniff Spots', body: 'The vets, groomers, parks and sitters dogs here use, ranked by neighbors’ Wags and Growls.' },
];

export const TOUR_STEPS: readonly TourStep[] = [
  { tab: 'discover', title: 'Discover', body: 'Today’s drop: a fresh handful of dogs near you, every day. Say WOOF to one you’d like to meet. If they WOOF back, it’s a match.' },
  { tab: 'pack', title: 'Pack', body: PACK_CHIPS[0].body, chips: PACK_CHIPS },
  { tab: 'matches', title: 'Matches', body: 'Everyone you matched with. Chat with the other dog parent and plan the playdate here.' },
  { tab: 'playroom', title: 'Playroom', body: 'Barkle is a new breed puzzle every day: six guesses. Then Zoomies to play, Treat Lab for keepsakes, and Adventures to do together outside.' },
  { tab: 'profile', title: 'Pupfile', body: 'Your dog’s profile and badge. If your dog ever goes missing, tap the red siren button up top to alert dog owners nearby.' },
];

/** Where the tour is: 0 welcome, 1..5 the steps, 6 the finishing card; chip is the Pack view. */
export interface TourPos {
  index: number;
  chip: PackView;
}

/**
 * Next (1) or Back (-1). On a step with views, Next and Back walk the views
 * first; arriving from the right lands on the last view.
 */
export function tourMove(pos: TourPos, dir: 1 | -1): TourPos {
  const views = TOUR_STEPS[pos.index - 1]?.chips?.map((c) => c.view) ?? [];
  const at = views.indexOf(pos.chip);
  if (at >= 0 && views[at + dir]) return { index: pos.index, chip: views[at + dir] };
  const index = pos.index + dir;
  const nextViews = TOUR_STEPS[index - 1]?.chips?.map((c) => c.view) ?? [];
  return { index, chip: (dir === 1 ? nextViews[0] : nextViews[nextViews.length - 1]) ?? 'days' };
}

const nameOf =(dogName: string | undefined) => dogName?.trim() || 'your pup';

export function tourWelcome(
  dogName: string | undefined,
  foundingNumber: number | null | undefined,
): { tag: string | null; title: string; body: string } {
  const name = nameOf(dogName);
  const body = 'Want a 30-second look around?';
  return typeof foundingNumber === 'number'
    ? { tag: `Founding Member #${foundingNumber}`, title: `Welcome, ${name}!`, body }
    : { tag: null, title: `Welcome to the pack, ${name}!`, body };
}

export function tourFinish(dogName: string | undefined): { title: string; body: string } {
  return {
    title: `You’re all set, ${nameOf(dogName)}!`,
    body: 'Start with today’s drop: say WOOF to a dog you’d like to meet. You can take this tour again from Pupfile settings.',
  };
}

export function tourSeenKey(uid: string): string {
  return `gdd.tourSeen.${uid}`;
}
