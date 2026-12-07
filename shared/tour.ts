// shared/tour.ts
// Wording for the first-run tour, shared by the website and the iPhone app.
// Each platform's AppTour walks these stops and really switches tabs.

export type TourTab = 'discover' | 'pack' | 'matches' | 'playroom' | 'profile';

/** The Pack screen's own views, as its `view` param names them. */
export type PackView = 'days' | 'feed' | 'spots';

// The moving tour: five pages (one story-bar segment each), each with the
// stops the bubble hops between. A target names the real thing on screen;
// web marks it with data-tour-target, the iPhone registers a ref under it.
export type TourTargetId =
  | 'drop-card' | 'pack-days' | 'pack-feed' | 'pack-spots' | 'tab-matches'
  | 'play-barkle' | 'play-zoomies' | 'play-treats' | 'pupfile-siren' | 'pupfile-care'
  | 'drop-woof';

export interface TourStop {
  target: TourTargetId;
  title: string;
  body: string;
  /** small: one line, a narrow bubble (tabs, buttons). large: a box. */
  size: 'small' | 'large';
  /** Query string the page needs for this stop, e.g. "view=feed". */
  query?: string;
}

export interface TourPage {
  tab: TourTab;
  stops: readonly TourStop[];
}

export const TOUR_PAGES: readonly TourPage[] = [
  { tab: 'discover', stops: [
    { target: 'drop-card', size: 'large', title: 'Today’s drop', body: 'A fresh handful of dogs near you, every day. Say WOOF to one you’d like to meet. WOOF back and it’s a match.' },
  ] },
  { tab: 'pack', stops: [
    { target: 'pack-days', size: 'small', query: 'view=days', title: 'Pack Days', body: 'Open group playdates at a public place. Just show up.' },
    { target: 'pack-feed', size: 'small', query: 'view=feed', title: 'Neighbarkhood', body: 'Your local dog noticeboard: lost dogs, heads-ups, sitter swaps.' },
    { target: 'pack-spots', size: 'small', query: 'view=spots', title: 'Sniff Spots', body: 'Vets, groomers and parks, ranked by neighbors’ Wags.' },
  ] },
  { tab: 'matches', stops: [
    { target: 'tab-matches', size: 'small', title: 'Matches', body: 'Everyone you matched with. Chat and plan the playdate here.' },
  ] },
  { tab: 'playroom', stops: [
    { target: 'play-barkle', size: 'large', title: 'Barkle', body: 'A new breed puzzle every day. Six guesses.' },
    { target: 'play-zoomies', size: 'small', title: 'Zoomies', body: 'Games to play: Snoot Boop and friends that talk back.' },
    { target: 'play-treats', size: 'small', title: 'Treat Lab', body: 'Keepsakes you make about your dog.' },
  ] },
  { tab: 'profile', stops: [
    { target: 'pupfile-siren', size: 'small', title: 'Lost dog siren', body: 'If your dog ever goes missing, tap this to alert owners nearby.' },
    { target: 'pupfile-care', size: 'small', query: 'tab=care', title: 'Care', body: 'Vet visits, meds and reminders, all in one place.' },
  ] },
];

/** Every stop in order, with where it sits. Cursor 0 is the welcome, 1..N the stops, N+1 the finale. */
export const TOUR_STOPS: readonly (TourStop & { tab: TourTab; page: number; part: number })[] =
  TOUR_PAGES.flatMap((p, page) => p.stops.map((s, part) => ({ ...s, tab: p.tab, page, part })));

export const WOOF_STOP: TourStop = {
  target: 'drop-woof', size: 'small', title: 'Say WOOF', body: 'Tap WOOF on your first dog. That’s it, you’re in.',
};

/** How full each page's story-bar segment is at this cursor, 0..1. */
export function storyFill(index: number): number[] {
  const at = TOUR_STOPS[Math.min(index, TOUR_STOPS.length) - 1];
  return TOUR_PAGES.map((p, page) => {
    if (!at || page > at.page) return 0;
    return page < at.page ? 1 : (at.part + 1) / p.stops.length;
  });
}

/** The next cursor in `dir` whose stop is on screen; the welcome and finale always are. */
export function stepPast(index: number, dir: 1 | -1, isMissing: (i: number) => boolean): number {
  let next = index + dir;
  while (next >= 1 && next <= TOUR_STOPS.length && isMissing(next)) next += dir;
  return Math.max(0, Math.min(next, TOUR_STOPS.length + 1));
}

/** WOOF only on a first run with a dog on top and its WOOF button on screen: never an RSVP, never on a replay. */
export function finale(replay: boolean, topKind: 'dog' | 'day' | null, woofShown = true): 'woof' | 'card' {
  return !replay && topKind === 'dog' && woofShown ? 'woof' : 'card';
}

const nameOf = (dogName: string | undefined) => dogName?.trim() || 'your pup';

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
