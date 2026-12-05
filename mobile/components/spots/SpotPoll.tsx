// A poll: two bars per business, wags and growls, scaled to the poll's largest
// count. The count beside each bar is what screen readers hear.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Paper, PaperButton, type } from '../pack/kit';
import type { Howl, PlaceDetails } from '../../lib/spots';
import { PLACE_CATEGORIES } from '../../../shared/places';
import { howlLine, type Spot, type Vote } from '../../../shared/spots';

/** No `place`: Apple has no details for it, or couldn't be asked. */
export interface PollRow { spot: Spot; place?: PlaceDetails }

interface Props {
  rows: PollRow[];
  mine: ReadonlyMap<string, Howl>;
  /** Names each row's type, for the All view. */
  showType?: boolean;
  /** With any block, no howl count is named. */
  hasBlocks?: boolean;
  /** Without it (an unfinished profile) the poll is read only. */
  onVote?: (row: PollRow, vote?: Vote) => void;
}

function Bar({ count, most, word, color }: { count: number; most: number; word: string; color: string }) {
  const label = `${count} ${word}${count === 1 ? '' : 's'}`;
  return (
    <View style={styles.barRow} accessible accessibilityLabel={label}>
      <View style={styles.track}><View style={[styles.fill, { width: `${(count / most) * 100}%`, backgroundColor: color }]} /></View>
      <Text style={[type.small, styles.count]}>{label}</Text>
    </View>
  );
}

export default function SpotPoll({ rows, mine, showType, hasBlocks, onVote }: Props) {
  const most = Math.max(1, ...rows.flatMap((r) => [r.spot.wags, r.spot.growls]));
  return (
    <>
      {rows.map((row) => {
        const { spot, place } = row;
        const voted = mine.get(spot.id)?.vote;
        const name = place?.name ?? 'this listing';
        const howls = howlLine(spot, hasBlocks);
        const openPlace = () => router.push({ pathname: '/places/[id]', params: { id: spot.id } });
        return (
          <Paper key={spot.id} style={styles.card}>
            {showType && <Text style={type.small}>{PLACE_CATEGORIES[spot.category]?.label}</Text>}
            <Pressable
              style={styles.name} accessibilityRole="link"
              onPress={openPlace}
            >
              <Text style={[type.strong, styles.link]}>{place?.name ?? 'Details unavailable'}</Text>
              <Text style={type.small}>{place?.address ?? 'Apple Maps has no details for this one right now.'}</Text>
            </Pressable>
            <Bar count={spot.wags} most={most} word="wag" color={colors.success} />
            <Bar count={spot.growls} most={most} word="growl" color={colors.danger} />
            {onVote && (voted ? (
              <PaperButton
                small label={`You ${voted === 'wag' ? 'wagged' : 'growled'}. Edit`} icon="pencil-outline"
                accessibilityLabel={`Edit your vote on ${name}`} onPress={() => onVote(row)}
              />
            ) : (
              <View style={styles.buttons}>
                <PaperButton small label="Wag" icon="thumb-up-outline" accessibilityLabel={`Wag at ${name}`} onPress={() => onVote(row, 'wag')} style={styles.button} />
                <PaperButton small label="Growl" icon="thumb-down-outline" accessibilityLabel={`Growl at ${name}`} onPress={() => onVote(row, 'growl')} style={styles.button} />
              </View>
            ))}
            {howls.link ? (
              <Pressable style={styles.name} accessibilityRole="link" accessibilityLabel={`${howls.text}, ${name}`} onPress={openPlace}>
                <Text style={[type.strong, styles.link, styles.howls]}>{howls.text}</Text>
              </Pressable>
            ) : <Text style={type.small}>{howls.text}</Text>}
          </Paper>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  name: { minHeight: 44, justifyContent: 'center' },
  link: { textDecorationLine: 'underline' },
  howls: { color: colors.rose, fontFamily: fonts.black },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { flex: 1, height: 14, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 7, overflow: 'hidden' },
  fill: { height: '100%' },
  count: { minWidth: 70 },
  buttons: { flexDirection: 'row', gap: 8 },
  button: { flex: 1 },
});
