// The drawing on each category and Sniff Spots tile, and the tiles' soft colors.
// The walker and paw shop are drawn in mobile/assets/icons/make-icons.cjs.

import { Image, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Glyph } from '../pack/kit';
import { TEMPLATE_GLYPHS } from './templates';
import { PLACE_ICONS } from '../../../shared/placeIcons';
import type { PlaceCategory } from '../../../shared/places';
import type { PostTemplate } from '../../../shared/cityFeed';

/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles static assets through require() */
const WALK = require('../../assets/icons/walk.png');
const PAWSHOP = require('../../assets/icons/pawshop.png');
/* eslint-enable @typescript-eslint/no-require-imports */

export const TEMPLATE_TINTS: Record<PostTemplate, string> = {
  walk_buddy: '#CDEFD9',
  free_lend: '#FFE2AE',
  recommend: '#DCEEFB',
  sitter_swap: '#F3E3F7',
  ask: '#F3ECDC',
  heads_up: '#FFD5C2',
  found_dog: '#FFD9E4',
};

export const PLACE_TINTS: Record<PlaceCategory, string> = {
  vet: '#FFD5C2',
  groomer: '#DCEEFB',
  daycare: '#FFE2AE',
  trainer: '#F3E3F7',
  park: '#CDEFD9',
  petstore: '#FFD9E4',
  sitter: '#E4E0F5',
  other: '#F3ECDC',
};

const SIZE = 30;

export function TemplateArt({ type, color }: { type: PostTemplate | 'all' | 'mine'; color: string }) {
  if (type === 'mine') return <Glyph name="paw" size={SIZE} color={color} />;
  if (type === 'walk_buddy') return <Image source={WALK} style={[styles.walk, { tintColor: color }]} />;
  if (type === 'sitter_swap') {
    return (
      <View style={styles.box}>
        <Glyph name="home-outline" size={SIZE + 4} color={color} />
        <View style={styles.paw}><Glyph name="paw" size={13} color={color} /></View>
      </View>
    );
  }
  if (type === 'found_dog') {
    return (
      <View style={styles.box}>
        <Glyph name={TEMPLATE_GLYPHS.found_dog} size={SIZE} color={color} />
        <View style={styles.question}><Text style={styles.questionText} allowFontScaling={false}>?</Text></View>
      </View>
    );
  }
  return <Glyph name={type === 'all' ? 'view-grid' : TEMPLATE_GLYPHS[type]} size={SIZE} color={color} />;
}

/** The paw shop keeps its own colors. */
export function PlaceArt({ category, color }: { category: PlaceCategory; color: string }) {
  if (category === 'petstore') return <Image source={PAWSHOP} style={styles.shop} />;
  return <Glyph name={PLACE_ICONS[category]} size={SIZE} color={color} />;
}

const styles = StyleSheet.create({
  box: { height: SIZE + 4, alignItems: 'center', justifyContent: 'center' },
  walk: { width: 41, height: SIZE },
  shop: { width: SIZE + 2, height: SIZE + 2 },
  paw: { position: 'absolute', top: 14 },
  question: {
    position: 'absolute', right: -8, bottom: -2, width: 16, height: 16, borderRadius: 8,
    backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center',
  },
  questionText: { fontFamily: fonts.black, fontSize: 11, lineHeight: 14, color: '#fff' },
});
