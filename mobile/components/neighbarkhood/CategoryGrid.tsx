// The Neighbarkhood's tiles in GRID_ORDER (All, My Barks and one per kind of post),
// each with a badge for what is new. Used on the home and in its sheet.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { TEMPLATE_TINTS, TemplateArt } from './TileArt';
import { GRID_ORDER, gridNewTotal, isTileEmpty, POST_TEMPLATES, tileDetail, tileLabel } from '../../../shared/cityFeed';
import type { CategoryCounts, FeedFilter } from '../../../shared/cityFeed';

interface Props {
  counts: CategoryCounts | null;
  /** The tile the feed below is filtered to. */
  selected: FeedFilter;
  /** The number on the My Barks tile. */
  barksNew: number;
  onPress: (type: FeedFilter) => void;
}

export default function CategoryGrid({ counts, selected, barksNew, onPress }: Props) {
  const total = gridNewTotal(counts);
  // The spoken label keeps the count and detail the tiles no longer show.
  const tiles = GRID_ORDER.map((type) => {
    if (type === 'all') {
      const detail = !counts ? '' : counts.all === 0 ? 'Nothing yet' : total > 0 ? `${total} new` : 'Nothing new';
      return { type, label: 'All', badge: total, empty: counts?.all === 0, spoken: tileLabel('All', counts?.all, detail, total) };
    }
    if (type === 'mine') {
      return { type, label: 'My Barks', badge: barksNew, empty: false, spoken: barksNew > 0 ? `My Barks, ${barksNew} new` : 'My Barks' };
    }
    const { label } = POST_TEMPLATES[type];
    const c = counts?.byTemplate[type];
    const badge = c?.newCount ?? 0;
    const detail = c ? tileDetail(type, c.count, c.newCount, c.newest, Date.now()) : '';
    return { type, label, badge, empty: !!c && isTileEmpty(type, c.count), spoken: tileLabel(label, c?.count, detail, badge) };
  });
  return (
    <View style={styles.grid}>
      {tiles.map((t) => {
        const on = t.type === selected;
        const tint = t.type === 'all' || t.type === 'mine' ? colors.cream : TEMPLATE_TINTS[t.type];
        return (
          <Pressable
            key={t.type}
            onPress={() => onPress(t.type)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.spoken}
            accessibilityHint="Filters the posts below"
            style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
          >
            <View style={[styles.tile, { backgroundColor: on ? colors.ink : tint }]}>
              <View style={t.empty && !on && styles.empty}><TemplateArt type={t.type} color={on ? colors.cream : colors.ink} /></View>
              <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4}>{t.label}</Text>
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
