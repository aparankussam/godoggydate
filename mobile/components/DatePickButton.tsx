// The phone's own date or time picker. Dates are MM/DD/YYYY, times HH:MM.
// By default a calendar button beside a typed date box (the box stays, for
// month-only and year-only dates); with `text`, a field that shows it.

import { useState } from 'react';
import { Keyboard, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { MIN_BIRTH_YEAR, formatUsDate, parseUsDateInput } from '../../shared/dates';
import { parsePlaydateTime } from '../../shared/playdates';
import { PrimaryButton, SecondaryButton } from './sticker';
import { colors, fonts } from '../constants/theme';

const two = (n: number) => String(n).padStart(2, '0');

// Dates are stored as YYYY-MM-DD; the picker speaks MM/DD/YYYY.
export const toUsDate = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8)}/${iso.slice(0, 4)}`;
export const fromUsDate = (us: string) => `${us.slice(6)}-${us.slice(0, 2)}-${us.slice(3, 5)}`;

export default function DatePickButton({ label, value, min = new Date(MIN_BIRTH_YEAR, 0, 1), max = new Date(), mode = 'date', text, onPick }: {
  label: string;
  value: string;
  min?: Date;
  max?: Date;
  mode?: 'date' | 'time';
  text?: string;
  onPick: (picked: string) => void;
}) {
  /** The date on the wheels while the iPhone sheet is open. */
  const [draft, setDraft] = useState<Date | null>(null);
  const isTime = mode === 'time';
  // Time wheels get the limits too: iOS reuses a closed date picker's native view,
  // and dropping them there sets both to 1970, which shows the wrong hour.
  const limits = { minimumDate: min, maximumDate: max };
  const write = (d: Date) => (isTime ? `${two(d.getHours())}:${two(d.getMinutes())}` : formatUsDate(d));

  function startDate(): Date {
    if (isTime) {
      // A fixed day, so a clock change today can't shift the picked time.
      const minutes = parsePlaydateTime(value) ?? 9 * 60;
      return new Date(2001, 0, 1, Math.floor(minutes / 60), minutes % 60);
    }
    const parsed = parseUsDateInput(value);
    const typed = parsed.ok
      ? new Date(parsed.value.year, (parsed.value.month ?? 1) - 1, parsed.value.day ?? 1)
      : new Date();
    return new Date(Math.min(max.getTime(), Math.max(min.getTime(), typed.getTime())));
  }

  function open() {
    Keyboard.dismiss();
    const start = startDate();
    // A reused native view skips a date equal to its last one, leaving wheels wherever
    // they stopped. write() ignores milliseconds, so vary them to force a reset.
    start.setMilliseconds(Date.now() % 1000);
    if (Platform.OS !== 'android') {
      setDraft(start);
      return;
    }
    DateTimePickerAndroid.open({
      value: start,
      mode,
      ...limits,
      onChange: (event, picked) => { if (event.type === 'set' && picked) onPick(write(picked)); },
    });
  }

  return (
    <>
      <Pressable
        style={[styles.button, text !== undefined && styles.field]}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={text === undefined ? `Pick ${label} from a calendar` : `${label}: ${text}`}
      >
        {text === undefined
          ? <MaterialCommunityIcons name="calendar" size={22} color={colors.ink} />
          : <Text style={styles.fieldText}>{text}</Text>}
      </Pressable>
      {draft ? (
        <Modal transparent animationType="slide" onRequestClose={() => setDraft(null)}>
          <View style={styles.backdrop}>
            <View style={styles.sheet} accessibilityViewIsModal>
              <Text style={styles.title} accessibilityRole="header">{label}</Text>
              <DateTimePicker
                value={draft}
                mode={mode}
                display="spinner"
                themeVariant="light"
                {...limits}
                onChange={(_event, picked) => picked && setDraft(picked)}
              />
              <PrimaryButton label="Done" onPress={() => { onPick(write(draft)); setDraft(null); }} />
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
  field: { width: 'auto', alignItems: 'flex-start', paddingHorizontal: 12 },
  fieldText: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: colors.cream, padding: 20, paddingBottom: 34, gap: 10, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  title: { fontFamily: fonts.display, fontSize: 22, color: colors.ink, textAlign: 'center' },
});
