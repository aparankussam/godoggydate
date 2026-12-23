// The Sniff Spots list: each place's rank (the number on its pin), score, bar,
// counts, top howl and your vote. The place page reuses the bar and the button.
// Mirrors web/components/spots/SpotPoll.tsx.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Glyph, Paper, PaperButton, Tag, type } from '../pack/kit';
import type { Howl, PlaceDetails } from '../../lib/spots';
import { PLACE_CATEGORIES } from '../../../shared/places';
import type { Spot } from '../../../shared/spots';
import { countsLine, scoreLabel } from '../../../shared/spotCards';

/** No `place`: Apple has no details for it, or couldn't be asked. */
export interface PollRow { spot: Spot; place?: PlaceDetails; howl?: Howl | null; rank?: number }

/** Green for wags over red for growls; the counts beside it say the numbers. */
export function ScoreBar({ spot }: { spot: Spot }) {
  const total = spot.wags + spot.growls;
  return (
    <View style={[styles.track, total > 0 && { backgroundColor: colors.danger }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.fill, { width: `${total ? (spot.wags / total) * 100 : 0}%` }]} />
    </View>
  );
}

export function VoteButton({ voted, name, onPress }: { voted?: Howl['vote']; name: string; onPress: () => void }) {
  const label = voted ? `You ${voted === 'wag' ? 'wagged' : 'growled'}. Edit` : 'Wag or Growl';
  return <PaperButton small label={label} icon={voted ? 'pencil-outline' : 'paw'} accessibilityLabel={`${label}, ${name}`} onPress={onPress} />;
}

interface Props {
  rows: PollRow[];
  mine: ReadonlyMap<string, Howl>;
  /** Names each row's type, for the All view. */
  showType?: boolean;
  /** With any block, no howl count is named. */
  hasBlocks?: boolean;
  /** Without it (an unfinished profile) the list is read only. */
  onVote?: (row: PollRow) => void;
}

export default function SpotPoll({ rows, mine, showType, hasBlocks, onVote }: Props) {
  return (
    <>
      {rows.map((row) => {
        const { spot, place, howl, rank } = row;
        const name = place?.name ?? 'Details unavailable';
        const counts = countsLine(spot, hasBlocks);
        const quote = howl ? `“${howl.howl}” by ${howl.dogName}${howl.upvotes ? `, ${howl.upvotes} ${howl.upvotes === 1 ? 'bone' : 'bones'}` : ''}` : '';
        const spoken = [rank && `Number ${rank}`, showType && PLACE_CATEGORIES[spot.category]?.label, name, place?.address, spot.businessId && 'Bookable', scoreLabel(spot), counts, quote]
          .filter(Boolean).join(', ');
        return (
          <Paper key={spot.id} style={styles.card}>
            <Pressable
              style={styles.body} accessibilityRole="link" accessibilityLabel={spoken}
              onPress={() => router.push({ pathname: '/places/[id]', params: { id: spot.id } })}
            >
              <View style={styles.head}>
                {!!rank && <View style={styles.rank}><Text style={styles.rankText} allowFontScaling={false}>{rank}</Text></View>}
                <View style={styles.grow}>
                  {showType && <Text style={type.small}>{PLACE_CATEGORIES[spot.category]?.label}</Text>}
                  <Text style={type.strong}>{name}</Text>
                  <Text style={type.small}>{place?.address ?? 'Apple Maps has no details for this one right now.'}</Text>
                  {!!spot.businessId && <Tag kraft label="Bookable" style={styles.tag} />}
                </View>
                <Text style={styles.score}>{scoreLabel(spot)}</Text>
              </View>
              <ScoreBar spot={spot} />
              <Text style={type.small}>{counts}</Text>
              {!!howl && (
                <View style={styles.quote}>
                  <Text style={styles.howl} numberOfLines={3}>“{howl.howl}”</Text>
                  <View style={styles.by}>
                    <Text style={[type.small, styles.shrink]}>{howl.dogName}</Text>
                    {howl.upvotes > 0 && (
                      <>
                        <Text style={type.small}>·</Text>
                        <Glyph name="bone" size={14} color={colors.brownMid} />
                        <Text style={type.small}>{howl.upvotes}</Text>
                      </>
                    )}
                  </View>
                </View>
              )}
            </Pressable>
            {onVote && <VoteButton voted={mine.get(spot.id)?.vote} name={name} onPress={() => onVote(row)} />}
          </Paper>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  body: { gap: 8, minHeight: 44 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rank: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  rankText: { fontFamily: fonts.black, fontSize: 14, color: colors.cream },
  grow: { flex: 1 },
  tag: { marginTop: 4 },
  shrink: { flexShrink: 1 },
  score: { fontFamily: fonts.black, fontSize: 17, color: colors.ink },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.creamDark },
  fill: { height: '100%', backgroundColor: colors.success },
  quote: { borderLeftWidth: 2, borderColor: colors.primary, paddingLeft: 10, gap: 2 },
  howl: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  by: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
