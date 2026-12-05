// mobile/components/discover/JoinSheet.tsx
// "I'm in" on a Pack Day card: the house rules, the agree box and Join, so
// nothing joins without agreement. Mirrors web/components/discover/JoinSheet.tsx.

import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { colors, fonts } from '../../constants/theme';
import { formatPackDayWhen, type PackDay } from '../../../shared/packDay';
import { joinPackDay, packDayErrorMessage } from '../../lib/packDay';
import { trackEvent } from '../../lib/analytics';
import PackDayRules from '../PackDayRules';
import { Heading, PaperButton, PinkButton, Slip } from '../pack/kit';

interface Props {
  /** The Pack Day being joined; null closes the sheet. */
  event: PackDay | null;
  onClose: () => void;
  onJoined: (event: PackDay) => void;
}

export default function JoinSheet({ event, onClose, onJoined }: Props) {
  const reduce = useReducedMotion();
  return (
    <Modal visible={event !== null} transparent animationType={reduce ? 'fade' : 'slide'} onRequestClose={onClose}>
      {event && <Body key={event.id} event={event} onClose={onClose} onJoined={onJoined} />}
    </Modal>
  );
}

function Body({ event, onClose, onJoined }: Props & { event: PackDay }) {
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    if (busy || !accepted) return;
    setBusy(true);
    setError(null);
    trackEvent('packday_rsvp', { eventId: event.id, via: 'drop' });
    try {
      await joinPackDay(event.id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onJoined(event);
    } catch (err) {
      setError(packDayErrorMessage(err, 'We couldn’t save your spot. Try again.'));
      setBusy(false);
    }
  }

  return (
    <View style={styles.backdrop} accessibilityViewIsModal>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content} bounces={false}>
        <Heading size={26}>{event.title}</Heading>
        <Text style={styles.facts}>{formatPackDayWhen(event)} · {event.placeName}</Text>
        <PackDayRules accepted={accepted} onChange={setAccepted} agreeLabel="I’ll follow these rules.">
          {error ? <Slip tone="error" live>{error}</Slip> : null}
          <PinkButton label={busy ? 'Saving…' : 'Join'} icon="paw" onPress={join} disabled={busy || !accepted} />
        </PackDayRules>
        <PaperButton label="Not now" onPress={onClose} disabled={busy} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(42,31,74,0.45)' },
  sheet: { flexGrow: 0, maxHeight: '88%', backgroundColor: colors.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 2, borderBottomWidth: 0, borderColor: colors.ink },
  content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 36, gap: 12 },
  facts: { fontFamily: fonts.black, fontSize: 15, lineHeight: 21, color: colors.ink },
});
