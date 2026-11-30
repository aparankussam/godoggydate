// How the seven post types are ordered and drawn in the Neighbarkhood screens.

import type { GlyphName } from '../pack/kit';
import type { PostTemplate } from '../../../shared/cityFeed';

export const TEMPLATE_ORDER: PostTemplate[] = ['walk_buddy', 'free_lend', 'recommend', 'sitter_swap', 'ask', 'heads_up', 'found_dog'];

export const TEMPLATE_GLYPHS: Record<PostTemplate, GlyphName> = {
  walk_buddy: 'dog-side',
  free_lend: 'gift',
  recommend: 'star',
  sitter_swap: 'handshake',
  ask: 'chat-question',
  heads_up: 'alert',
  found_dog: 'magnify',
};
