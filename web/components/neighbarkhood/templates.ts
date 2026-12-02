// How the seven post types are ordered and drawn in the Neighbarkhood screens.
// Mirrors mobile/components/neighbarkhood/templates.ts.

import type { IconName } from '../icons';
import type { PostTemplate } from '../../../shared/cityFeed';

export const TEMPLATE_ORDER: PostTemplate[] = ['walk_buddy', 'free_lend', 'recommend', 'sitter_swap', 'ask', 'heads_up', 'found_dog'];

export const TEMPLATE_ICONS: Record<PostTemplate, IconName> = {
  walk_buddy: 'dog-side',
  free_lend: 'gift',
  recommend: 'fire-hydrant',
  sitter_swap: 'home-heart',
  ask: 'chat-question',
  heads_up: 'bullhorn',
  found_dog: 'dog',
};
