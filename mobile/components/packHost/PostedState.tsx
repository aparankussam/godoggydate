// mobile/components/packHost/PostedState.tsx
// What the host sees right after posting (?new=1): "You're on the map", invite
// matches, share and calendar. Mirrors web/components/packHost/PostedState.tsx.

import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { PaperButton, PinkButton } from '../pack/kit';
import { formatPackDayWhen } from '../../../shared/packDay';
import type { PackDay } from '../../../shared/packDay';
import { absoluteWhenLabel } from '../../../shared/packDayPlans';
import { PackDayPicture } from './PlanPicker';
import InviteMatches from './InviteMatches';

interface Props {
  event: PackDay;
  uid: string;
  dogPhoto: string | null;
  onShare: () => void;
  onCalendar: () => void;
  onSeePackDay: () => void;
  invited: ReadonlyMap<string, 'sending' | 'sent'>;
  onInvited: (matchId: string, status: 'sending' | 'sent' | null) => void;
}

export default function PostedState({ event, uid, dogPhoto, onShare, onCalendar, onSeePackDay, invited, onInvited }: Props) {
  return (
    <View style={styles.box}>
      <PackDayPicture format={event.format} photo={dogPhoto} style={styles.pic} />
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">You’re on the map</Text>
        <Text style={styles.line}>{event.title} · {formatPackDayWhen(event)} · {event.placeName}</Text>
      </View>
      <View style={styles.full}>
        <InviteMatches
          eventId={event.id}
          uid={uid}
          dogName={event.hostDogName || 'Your dog'}
          title={event.title}
          whenLabel={absoluteWhenLabel(event.localDate, event.localTime)}
          invited={invited}
          onInvited={onInvited}
        />
      </View>
      <PinkButton label="Share the flyer" onPress={onShare} style={styles.full} />
      <View style={[styles.full, styles.pair]}>
        <PaperButton label="Add to calendar" onPress={onCalendar} style={styles.half} />
        <PaperButton label="See my Pack Day" onPress={onSeePackDay} style={styles.half} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: 14 },
  pic: { marginTop: 8, width: 150, height: 150, borderRadius: 75, borderWidth: 3, borderColor: colors.ink, overflow: 'hidden' },
  head: { alignItems: 'center', gap: 8 },
  title: { fontFamily: fonts.display, fontSize: 38, lineHeight: 42, color: colors.ink, textAlign: 'center' },
  line: { fontFamily: fonts.black, fontSize: 15, color: colors.brownMid, textAlign: 'center' },
  full: { alignSelf: 'stretch' },
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
