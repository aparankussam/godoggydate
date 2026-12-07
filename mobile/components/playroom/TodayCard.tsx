// mobile/components/playroom/TodayCard.tsx
// The Playroom's first card: today's Barkle (the daily habit), then "{dog}'s
// pick": one untried toy in the dog's own voice, beside a lap ring of 15 ticks
// (one per toy) with the dog's own photo running round it. Replaces the old
// row of dots, which read as text with lots of dots. Drawn with plain Views
// (no SVG package in this app). Mirrors web/components/playroom/TodayCard.tsx.

import { Image, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { PaperButton, PinkButton, card } from '../pack/kit';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CHARM_LIST, charmLabel, charmVoiceLine } from '../../../shared/charms';
import type { Charm } from '../../lib/charms';
import { useTourTarget } from '../../lib/tourTargets';

const RING = 84;
const RADIUS = 33;
const TICKS = CHARM_LIST.length;

export default function TodayCard({
  dogName,
  photo,
  streakLine,
  onPlayBarkle,
  pick,
  onTryPick,
  onPlayAgain,
  earned,
}: {
  dogName: string;
  photo: string | null;
  streakLine: string;
  onPlayBarkle: () => void;
  pick: Charm | null;
  onTryPick: (charm: Charm) => void;
  onPlayAgain: () => void;
  earned: string[];
}) {
  const tried = CHARM_LIST.filter((c) => earned.includes(c.id)).length;
  const barkleSpot = useTourTarget('play-barkle');
  return (
    <View style={[card.paper, styles.wrap]}>
      <Text style={styles.eyebrow}>Today in the Playroom</Text>

      <View ref={barkleSpot.ref} onLayout={barkleSpot.onLayout} collapsable={false} style={styles.barkleRow}>
        <Text style={styles.barkleTitle} numberOfLines={2}>{streakLine}</Text>
        <PaperButton small label="Play" onPress={onPlayBarkle} />
      </View>

      <View style={styles.divider} />

      <Text style={styles.pickEyebrow}>{dogName}&apos;s pick</Text>
      <View style={styles.pickRow}>
        <LapRing tried={tried} photo={photo} done={!pick} />
        <View style={styles.pickText}>
          {pick ? (
            <>
              <Text style={styles.pickTitle} numberOfLines={2}>{charmLabel(pick, dogName)}</Text>
              <Text style={styles.pickVoice} numberOfLines={3}>&ldquo;{charmVoiceLine(pick, dogName)}&rdquo;</Text>
            </>
          ) : (
            <>
              <Text style={styles.pickTitle}>Lap done!</Text>
              <Text style={styles.pickVoice}>&ldquo;I tried everything. Again, please.&rdquo;</Text>
            </>
          )}
        </View>
      </View>
      {pick ? (
        <PinkButton label="Try it" onPress={() => onTryPick(pick)} style={styles.cta} />
      ) : (
        <PinkButton label="Play a favorite again" onPress={onPlayAgain} style={styles.cta} />
      )}
    </View>
  );
}

/** 15 ticks round a circle, gold for each toy tried, with the dog at the last
 *  gold tick. A full lap turns the middle into a trophy and sends the dog back
 *  to the start line. */
function LapRing({ tried, photo, done }: { tried: number; photo: string | null; done: boolean }) {
  const c = RING / 2;
  const angle = (i: number) => (i / TICKS) * 2 * Math.PI - Math.PI / 2;
  const at = (i: number, r: number) => ({ x: c + r * Math.cos(angle(i)), y: c + r * Math.sin(angle(i)) });
  const runner = at(done || tried === 0 ? 0 : tried - 1, RADIUS);
  return (
    <View style={styles.ring} accessibilityLabel={`${tried} of ${TICKS} toys tried`}>
      {CHARM_LIST.map((charm, i) => {
        const p = at(i, RADIUS);
        return (
          <View
            key={charm.id}
            style={[
              styles.tick,
              (done || i < tried) && styles.tickOn,
              { left: p.x - 5, top: p.y - 3.5, transform: [{ rotate: `${(i / TICKS) * 360}deg` }] },
            ]}
          />
        );
      })}
      <View style={styles.center}>
        {done ? (
          <MaterialCommunityIcons name="trophy" size={26} color={colors.amberSpine} />
        ) : (
          <>
            <Text style={styles.count}>{tried}</Text>
            <Text style={styles.countOf}>of {TICKS}</Text>
          </>
        )}
      </View>
      <View style={[styles.runner, { left: runner.x - 13, top: runner.y - 13 }]}>
        {photo ? <Image source={{ uri: photo }} style={styles.runnerPhoto} /> : <Text style={styles.runnerEmoji}>🐶</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 22, padding: 16, gap: 10 },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.rose },
  barkleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barkleTitle: { flex: 1, fontFamily: fonts.display, fontSize: 20, lineHeight: 24, color: colors.ink },
  divider: { height: 2, backgroundColor: colors.border },
  pickEyebrow: { fontFamily: fonts.black, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.rose },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pickText: { flex: 1, minWidth: 0, gap: 3 },
  pickTitle: { fontFamily: fonts.display, fontSize: 20, lineHeight: 24, color: colors.ink },
  pickVoice: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.brownMid, fontStyle: 'italic' },
  cta: { alignSelf: 'stretch' },
  ring: { width: RING, height: RING, flexShrink: 0 },
  tick: { position: 'absolute', width: 10, height: 7, borderRadius: 3.5, backgroundColor: colors.skyLight },
  tickOn: { backgroundColor: colors.gold },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  count: { fontFamily: fonts.black, fontSize: 18, lineHeight: 20, color: colors.ink },
  countOf: { fontFamily: fonts.bold, fontSize: 10, color: colors.brownMid },
  runner: {
    position: 'absolute', width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.ink,
    backgroundColor: colors.kraft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  runnerPhoto: { width: 22, height: 22, borderRadius: 11 },
  runnerEmoji: { fontSize: 13 },
});
