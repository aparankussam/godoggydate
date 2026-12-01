// The Neighbarkhood's category tiles: All, then one per kind of post, with a badge
// for what is new since you last opened it. Used on the home and in its sheet.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Glyph, Paper } from '../pack/kit';
import { TEMPLATE_GLYPHS, TEMPLATE_ORDER } from './templates';
import { isTileEmpty, POST_TEMPLATES, tileDetail } from '../../../shared/cityFeed';
import type { CategoryCounts, PostTemplate } from '../../../shared/cityFeed';

export function newTotal(counts: CategoryCounts | null): number {
  return counts ? TEMPLATE_ORDER.reduce((n, k) => n + counts.byTemplate[k].newCount, 0) : 0;
}

export default function CategoryGrid({ counts, onPress }: { counts: CategoryCounts | null; onPress: (type: PostTemplate | 'all') => void }) {
  const total = newTotal(counts);
  // The spoken label keeps the count and detail the tiles no longer show.
  const tiles = [
    {
      type: 'all' as const, label: 'All', glyph: 'view-grid' as const, count: counts?.all, badge: total, empty: counts?.all === 0,
      detail: !counts ? '' : counts.all === 0 ? 'Nothing yet' : total > 0 ? `${total} new` : 'Nothing new',
    },
    ...TEMPLATE_ORDER.map((k) => {
      const c = counts?.byTemplate[k];
      return {
        type: k, label: POST_TEMPLATES[k].label, glyph: TEMPLATE_GLYPHS[k], count: c?.count, badge: c?.newCount ?? 0,
        empty: !!c && isTileEmpty(k, c.count, c.places),
        detail: c ? tileDetail(k, c.count, c.newCount, c.newest, Date.now(), c.places) : '',
      };
    }),
  ];
  return (
    <Paper padded={false} style={styles.grid}>
      {tiles.map((t) => {
        const all = t.type === 'all';
        return (
          <Pressable
            key={t.type}
            onPress={() => onPress(t.type)}
            accessibilityRole="button"
            accessibilityState={{ selected: all }}
            accessibilityLabel={t.count === undefined ? t.label : `${t.label}, ${t.count} ${t.count === 1 ? 'post' : 'posts'}, ${t.detail}`}
            accessibilityHint={all ? 'Shows the list of posts' : undefined}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
          >
            <View style={[styles.circle, t.empty && styles.circleEmpty, all && styles.circleOn]}>
              <Glyph name={t.glyph} size={22} color={all ? colors.cream : colors.ink} />
              {t.badge > 0 && (
                <View style={styles.badge}><Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>{t.badge}</Text></View>
              )}
            </View>
            <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t.label}</Text>
          </Pressable>
        );
      })}
    </Paper>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 8, paddingHorizontal: 4, rowGap: 8 },
  tile: { width: '25%', minHeight: 68, alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  circle: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.creamDark },
  circleEmpty: { borderStyle: 'dashed', backgroundColor: colors.cream },
  circleOn: { backgroundColor: colors.ink },
  badge: {
    position: 'absolute', top: -6, right: -8, minWidth: 20, paddingHorizontal: 4, paddingVertical: 1,
    borderRadius: 999, borderWidth: 2, borderColor: colors.cream, backgroundColor: colors.rose, alignItems: 'center',
  },
  badgeText: { fontFamily: fonts.black, fontSize: 11, color: colors.cream },
  label: { alignSelf: 'stretch', textAlign: 'center', fontFamily: fonts.black, fontSize: 12, color: colors.ink },
  pressed: { opacity: 0.7 },
});
