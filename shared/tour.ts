// shared/tour.ts
// The first-run tour's wording and order, the same on web and iPhone. Each
// platform maps a step's tab to its own route and remembers, per account and
// device, that the tour was seen (see web/lib/tour.ts, mobile/lib/tour.ts).

export type TourTab = 'discover' | 'pack' | 'matches' | 'playroom' | 'profile';

export interface TourStep {
  tab: TourTab;
  title: string;
  body: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    tab: 'discover',
    title: 'Discover',
    body: 'Today’s drop: a fresh handful of dogs near you, every day. Say WOOF to one you’d like to meet. If they WOOF back, it’s a match.',
  },
  {
    tab: 'pack',
    title: 'Pack',
    body: 'Pack Days are open group playdates at a public place, an easy first outing. Neighbarkhood is what’s happening nearby, and Sniff Spots are dog-friendly places.',
  },
  {
    tab: 'matches',
    title: 'Matches',
    body: 'Everyone you matched with. Chat with the other dog parent and plan the playdate here.',
  },
  {
    tab: 'playroom',
    title: 'Playroom',
    body: 'Games, keepsakes and real-world adventures for your dog. Something fun while you wait for matches.',
  },
  {
    tab: 'profile',
    title: 'Pupfile',
    body: 'Your dog’s profile and badge. A good photo and a few lines about them get more WOOFs.',
  },
];

export function tourWelcome(
  dogName: string | undefined,
  foundingNumber: number | null | undefined,
): { title: string; body: string } {
  const name = dogName?.trim() || 'your pup';
  const ask = 'Want a 30-second look around?';
  return typeof foundingNumber === 'number'
    ? { title: `Welcome, ${name}!`, body: `You’re Founding Member #${foundingNumber}. ${ask}` }
    : { title: `Welcome to the pack, ${name}!`, body: ask };
}

export function tourSeenKey(uid: string): string {
  return `gdd.tourSeen.${uid}`;
}
