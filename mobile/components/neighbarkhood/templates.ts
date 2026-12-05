// How the post types are ordered and drawn in the Neighbarkhood screens, and the
// field styles their forms share. 'recommend' is old data: it keeps a glyph but
// isn't offered.

import { StyleSheet } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import type { GlyphName } from '../pack/kit';
import type { PostTemplate } from '../../../shared/cityFeed';

export const TEMPLATE_ORDER: PostTemplate[] = ['walk_buddy', 'free_lend', 'sitter_swap', 'ask', 'heads_up', 'found_dog'];

export const TEMPLATE_GLYPHS: Record<PostTemplate, GlyphName> = {
  walk_buddy: 'dog-side',
  free_lend: 'gift',
  recommend: 'fire-hydrant',
  sitter_swap: 'home-heart',
  ask: 'chat-question',
  heads_up: 'bullhorn',
  found_dog: 'dog',
};

export const formStyles = StyleSheet.create({
  form: { gap: 10, marginBottom: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: {
    borderWidth: 2, borderColor: colors.ink, borderRadius: 12, backgroundColor: colors.cream,
    minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.bold, fontSize: 15, color: colors.ink,
  },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
});
