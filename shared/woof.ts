// What the Neighbarkhood dog card offers for one dog. No imports: both apps read it.

export type WoofState = 'own' | 'unavailable' | 'memorial' | 'finish_profile' | 'woof' | 'woofed' | 'matched';

export function woofState(input: {
  viewerUid: string; dogUid: string; dogExists: boolean; dogComplete: boolean; memorial: boolean;
  viewerComplete: boolean; viewerMemorial: boolean; blocked: boolean; liked: boolean; matched: boolean;
}): WoofState {
  if (input.dogUid === input.viewerUid) return 'own';
  // One answer for all of these, so a block is never revealed.
  if (!input.dogExists || !input.dogComplete || input.blocked || input.dogUid.startsWith('user_seed_')) return 'unavailable';
  // Either dog: Discover neither offers a memorialised dog nor lets its owner like.
  if (input.memorial || input.viewerMemorial) return 'memorial';
  if (!input.viewerComplete) return 'finish_profile';
  if (input.matched) return 'matched';
  return input.liked ? 'woofed' : 'woof';
}
