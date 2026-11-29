// Calendar button beside a typed date box: the phone's own picker, written back
// as MM/DD/YYYY. The box stays, for month-only and year-only dates.

import { useState } from 'react';
import { Keyboard, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { MIN_BIRTH_YEAR, formatUsDate, parseUsDateInput } from '../../shared/dates';
import { PrimaryButton, SecondaryButton } from './sticker';
import { colors, fonts } from '../constants/theme';

export default function DatePickButton({ label, value, max = new Date(), onPick }: {
  label: string;
  value: string;
  max?: Date;
  onPick: (usDate: string) => void;
}) {
  /** The date on the wheels while the iPhone sheet is open. */
  const [draft, setDraft] = useState<Date | null>(null);
  const min = new Date(MIN_BIRTH_YEAR, 0, 1);

  function open() {
    Keyboard.dismiss();
    const parsed = parseUsDateInput(value);
    const typed = parsed.ok
      ? new Date(parsed.value.year, (parsed.value.month ?? 1) - 1, parsed.value.day ?? 1)
      : new Date();
    const start = new Date(Math.min(max.getTime(), Math.max(min.getTime(), typed.getTime())));
    if (Platform.OS !== 'android') {
      setDraft(start);
      return;
    }
    DateTimePickerAndroid.open({
      value: start,
      mode: 'date',
      minimumDate: min,
      maximumDate: max,
      onChange: (event, picked) => { if (event.type === 'set' && picked) onPick(formatUsDate(picked)); },
    });
  }

  return (
    <>
      <Pressable
        style={styles.button}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`Pick ${label} from a calendar`}
      >
        <MaterialCommunityIcons name="calendar" size={22} color={colors.ink} />
      </Pressable>
      {draft ? (
        <Modal transparent animationType="slide" onRequestClose={() => setDraft(null)}>
          <View style={styles.backdrop}>
            <View style={styles.sheet} accessibilityViewIsModal>
              <Text style={styles.title} accessibilityRole="header">{label}</Text>
              <DateTimePicker
                value={draft}
                mode="date"
                display="spinner"
                themeVariant="light"
                minimumDate={min}
                maximumDate={max}
                onChange={(_event, picked) => picked && setDraft(picked)}
              />
              <PrimaryButton label="Done" onPress={() => { onPick(formatUsDate(draft)); setDraft(null); }} />
              <SecondaryButton label="Cancel" onPress={() => setDraft(null)} />
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 48, alignSelf: 'stretch', minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: colors.ink, borderRadius: 14, backgroundColor: colors.cream,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: colors.cream, padding: 20, paddingBottom: 34, gap: 10, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  title: { fontFamily: fonts.display, fontSize: 22, color: colors.ink, textAlign: 'center' },
});
