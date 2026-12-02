// The Neighbarkhood's category tiles: All, then one per kind of post, with a badge
// for what is new since you last opened it. Used on the home and in its sheet.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { TEMPLATE_ORDER } from './templates';
import { TEMPLATE_TINTS, TemplateArt } from './TileArt';
import { isTileEmpty, POST_TEMPLATES, tileDetail, tileLabel } from '../../../shared/cityFeed';
import type { CategoryCounts, PostTemplate } from '../../../shared/cityFeed';

export function newTotal(counts: CategoryCounts | null): number {
  return counts ? TEMPLATE_ORDER.reduce((n, k) => n + counts.byTemplate[k].newCount, 0) : 0;
}

export default function CategoryGrid({ counts, onPress }: { counts: CategoryCounts | null; onPress: (type: PostTemplate | 'all') => void }) {
  const total = newTotal(counts);
  // The spoken label keeps the count and detail the tiles no longer show.
  const tiles = [
    {
      type: 'all' as const, label: 'All', count: counts?.all, badge: total, empty: counts?.all === 0,
      detail: !counts ? '' : counts.all === 0 ? 'Nothing yet' : total > 0 ? `${total} new` : 'Nothing new',
    },
    ...TEMPLATE_ORDER.map((k) => {
      const c = counts?.byTemplate[k];
      return {
        type: k, label: POST_TEMPLATES[k].label, count: c?.count, badge: c?.newCount ?? 0,
        empty: !!c && isTileEmpty(k, c.count, c.places),
        detail: c ? tileDetail(k, c.count, c.newCount, c.newest, Date.now(), c.places) : '',
      };
    }),
  ];
  return (
    <View style={styles.grid}>
      {tiles.map((t) => {
        const all = t.type === 'all';
        return (
          <Pressable
            key={t.type}
            onPress={() => onPress(t.type)}
            accessibilityRole="button"
            accessibilityState={{ selected: all }}
            accessibilityLabel={tileLabel(t.label, t.count, t.detail, t.badge)}
            accessibilityHint={all ? 'Shows the list of posts' : undefined}
            style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
          >
            <View style={[styles.tile, { backgroundColor: t.type === 'all' ? colors.ink : TEMPLATE_TINTS[t.type] }]}>
              <View style={t.empty && styles.empty}><TemplateArt type={t.type} color={all ? colors.cream : colors.ink} /></View>
              <Text style={[styles.label, all && styles.labelOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4}>{t.label}</Text>
            </View>
            {t.badge > 0 && (
              <View style={styles.badge}><Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>{t.badge}</Text></View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3, rowGap: 6 },
  cell: { width: '25%', paddingHorizontal: 3 },
  tile: { aspectRatio: 1, borderWidth: 2, borderColor: colors.ink, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 3 },
  empty: { opacity: 0.45 },
  badge: {
    position: 'absolute', top: -4, right: -1, minWidth: 20, paddingHorizontal: 4, paddingVertical: 1,
    borderRadius: 999, borderWidth: 2, borderColor: colors.cream, backgroundColor: colors.rose, alignItems: 'center',
  },
  badgeText: { fontFamily: fonts.black, fontSize: 11, color: colors.cream },
  label: { alignSelf: 'stretch', textAlign: 'center', fontFamily: fonts.black, fontSize: 12, color: colors.ink },
  labelOn: { color: colors.cream },
  pressed: { opacity: 0.7 },
});
