// mobile/components/RemindersSection.tsx
// Mirrors web/components/RemindersSection.tsx — Cadence. Uses quick-pick
// interval chips instead of a native date picker: no
// @react-native-community/datetimepicker dependency exists in this project
// yet, and adding one needs a native rebuild that can't be verified in this
// pass, so due dates are set via relative intervals (works for every preset
// except a truly arbitrary date, which falls back to typed month/day/year).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts, radius, secondaryButton } from '../constants/theme';
import { Glyph } from './pack/kit';
import { REMINDER_PRESETS, completeReminder, createReminder, deleteReminder } from '../lib/reminders';
import type { Reminder, ReminderType } from '../../shared/types';
import { APPOINTMENT_REMINDER_TYPES } from '../../shared/types';
import { formatDoseTime, isSameLocalDay, nextDoseAt, reminderDueLabel } from '../../shared/dates';
import { formatPlaydateClock, parsePlaydateTime } from '../../shared/playdates';
import { askForMedAlarms, syncMedAlarms } from '../lib/medAlarms';
import { trackEvent } from '../lib/analytics';

interface Props {
  dogId: string;
  reminders: Reminder[];
  /** Owner only: offered after a reminder is removed, in case that is why. */
  dogName?: string;
  onPassedAway?: () => void;
  /** Memorial mode: the list stays, the phone stops pinging. */
  memorial?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const QUICK_PICKS: { label: string; days: number }[] = [
  { label: '1 week', days: 7 },
  { label: '1 month', days: 30 },
  { label: '3 months', days: 90 },
  { label: '1 year', days: 365 },
];

const DOSE_TIMES: { label: string; hour: number }[] = [
  { label: 'Morning 8 AM', hour: 8 },
  { label: 'Midday 12 PM', hour: 12 },
  { label: 'Evening 6 PM', hour: 18 },
  { label: 'Bedtime 9 PM', hour: 21 },
];

// Wording lives in shared/dates.ts's reminderDueLabel so the same reminder
// can't describe itself two different ways across tabs or platforms.
const dueLabel = reminderDueLabel;

// The usual ones, offered as one-tap starters (never pre-made: a fake due date could be trusted).
const QUICK_ADD_TYPES: ReminderType[] = ['heartworm', 'flea_tick', 'rabies', 'vet_visit', 'microchip_check', 'grooming'];

export default function RemindersSection({ dogId, reminders, dogName, onPassedAway, memorial }: Props) {
  const [removedOne, setRemovedOne] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [presetType, setPresetType] = useState<ReminderType>('heartworm');
  const [customLabel, setCustomLabel] = useState('');
  const [dueDateMs, setDueDateMs] = useState(Date.now() + 30 * DAY_MS);
  const [customMonth, setCustomMonth] = useState('');
  const [customDay, setCustomDay] = useState('');
  const [customYear, setCustomYear] = useState('');
  const [useCustomDate, setUseCustomDate] = useState(false);
  const [repeats, setRepeats] = useState(true);
  const [doseHour, setDoseHour] = useState(8);
  const [timeHour, setTimeHour] = useState('');
  const [timeMinute, setTimeMinute] = useState('');
  const [timeMeridiem, setTimeMeridiem] = useState<'AM' | 'PM'>('AM');
  const [location, setLocation] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [celebrateId, setCelebrateId] = useState<string | null>(null);
  const quickAdd = useMemo(
    () => QUICK_ADD_TYPES.filter((t) => !reminders.some((r) => r.type === t))
      .map((t) => REMINDER_PRESETS.find((p) => p.type === t))
      .filter((p): p is (typeof REMINDER_PRESETS)[number] => !!p),
    [reminders],
  );

  function startQuickAdd(type: ReminderType) {
    setPresetType(type);
    setRepeats(true);
    setError(null);
    setShowAdd(true);
  }
  const celebrateOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!celebrateId) return;
    celebrateOpacity.setValue(0);
    Animated.sequence([
      Animated.timing(celebrateOpacity, { toValue: 1, duration: 150, useNativeDriver: true }),
      Animated.delay(900),
      Animated.timing(celebrateOpacity, { toValue: 0, duration: 250, useNativeDriver: true }),
    ]).start(() => setCelebrateId(null));
  }, [celebrateId, celebrateOpacity]);

  // Keep this phone's daily medicine pings in step with the list.
  useEffect(() => { void syncMedAlarms(dogId, memorial ? [] : reminders); }, [dogId, memorial, reminders]);

  const isMed = presetType === 'medication';
  const isAppointment = APPOINTMENT_REMINDER_TYPES.includes(presetType);
  const preset = useMemo(() => REMINDER_PRESETS.find((p) => p.type === presetType) ?? REMINDER_PRESETS[0], [presetType]);
  const sorted = useMemo(() => [...reminders].sort((a, b) => a.dueDate - b.dueDate), [reminders]);

  /** Typed hour/minute/AM-PM → stored 'HH:MM' 24-hour, or undefined if incomplete/invalid. */
  function appointmentTime(): string | undefined {
    const h = parseInt(timeHour, 10);
    const m = parseInt(timeMinute, 10);
    if (!h || h < 1 || h > 12 || Number.isNaN(m) || m < 0 || m > 59 || timeMinute === '') return undefined;
    const h24 = timeMeridiem === 'PM' ? (h % 12) + 12 : h % 12;
    return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  async function handleAddToCalendar(r: Reminder) {
    trackEvent('reminder_calendar', { type: r.type, method: 'share' });
    const minutes = parsePlaydateTime(r.time);
    const when = minutes !== null ? `${dueLabel(r.dueDate).text} at ${formatPlaydateClock(minutes)}` : dueLabel(r.dueDate).text;
    const lines = [r.label, when, r.location].filter(Boolean);
    try {
      await Share.share({ message: lines.join('\n') });
    } catch {
      // A dismissed share sheet isn't an error worth showing.
    }
  }

  async function handleAdd() {
    const label = presetType === 'custom' || isMed ? customLabel.trim() : preset.defaultLabel;
    if (!label) {
      setError(isMed ? 'Name the medicine' : 'Give it a name');
      return;
    }

    let dueDate = isMed ? nextDoseAt(doseHour, 0) : dueDateMs;
    if (useCustomDate && !isMed) {
      const m = parseInt(customMonth, 10);
      const d = parseInt(customDay, 10);
      const y = parseInt(customYear, 10);
      if (!m || !d || !y || m < 1 || m > 12 || d < 1 || d > 31 || y < 2020) {
        setError('Enter a valid month, day, and year');
        return;
      }
      // Range checks alone accept impossible dates: JS silently rolls them
      // over, so "02/30/2026" became March 2 without telling the user. Confirm
      // the constructed date reads back as the one they typed.
      const candidate = new Date(y, m - 1, d, 12);
      if (
        candidate.getFullYear() !== y ||
        candidate.getMonth() !== m - 1 ||
        candidate.getDate() !== d
      ) {
        setError(`There's no such date as ${m}/${d}/${y}`);
        return;
      }
      dueDate = candidate.getTime();
    }

    setSaving(true);
    setError(null);
    // Ask before saving, so the list update that follows can schedule the ping.
    if (isMed) await askForMedAlarms();
    try {
      await createReminder(dogId, {
        label,
        type: presetType,
        dueDate,
        time: isAppointment ? appointmentTime() : undefined,
        location: isAppointment ? location : undefined,
        recurrenceDays: repeats || isMed ? preset.recurrenceDays : undefined,
      });
      setShowAdd(false);
      setCustomLabel('');
      setUseCustomDate(false);
      setTimeHour('');
      setTimeMinute('');
      setLocation('');
    } catch {
      setError('Could not save — try again');
    } finally {
      setSaving(false);
    }
  }

  async function handleComplete(reminder: Reminder) {
    setBusyId(reminder.id);
    try {
      const result = await completeReminder(dogId, reminder);
      // Only celebrate a REAL streak (2+ on-time completions in a row) —
      // a single completion isn't a streak yet, and a reset-to-0 (late
      // completion) shouldn't look like a win.
      if (result && result.streak >= 2) {
        setCelebrateId(reminder.id);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(reminder: Reminder) {
    setBusyId(reminder.id);
    try {
      await deleteReminder(dogId, reminder.id);
      setRemovedOne(true);
    } catch {
      setBusyId(null);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Reminders</Text>
          <Text style={styles.subtitle}>The dates nobody holds in their head</Text>
        </View>
        <Pressable onPress={() => setShowAdd((v) => !v)}>
          <Text style={styles.addLink}>{showAdd ? 'Cancel' : '+ Add reminder'}</Text>
        </Pressable>
      </View>

      {showAdd && (
        <View style={styles.addForm}>
          <View style={styles.chipRow}>
            {REMINDER_PRESETS.map((p) => (
              <Pressable
                key={p.type}
                onPress={() => setPresetType(p.type)}
                style={[styles.presetChip, presetType === p.type && styles.presetChipActive]}
              >
                <Text style={[styles.presetChipText, presetType === p.type && styles.presetChipTextActive]}>
                  {p.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {(presetType === 'custom' || isMed) && (
            <TextInput
              value={customLabel}
              onChangeText={setCustomLabel}
              placeholder={isMed ? 'e.g. Apoquel, 1 tablet' : 'e.g. Refill anxiety meds'}
              placeholderTextColor={colors.brownLight}
              maxLength={60}
              returnKeyType="done"
              style={styles.input}
            />
          )}

          <Text style={styles.helpText}>{preset.helpText}</Text>

          {isMed ? (
            <View style={styles.chipRow}>
              {DOSE_TIMES.map((t) => (
                <Pressable
                  key={t.hour}
                  onPress={() => setDoseHour(t.hour)}
                  style={[styles.presetChip, doseHour === t.hour && styles.presetChipActive]}
                >
                  <Text style={[styles.presetChipText, doseHour === t.hour && styles.presetChipTextActive]}>{t.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : !useCustomDate ? (
            <>
              <View style={styles.chipRow}>
                {QUICK_PICKS.map((q) => {
                  const active = !useCustomDate && Math.abs(dueDateMs - (Date.now() + q.days * DAY_MS)) < DAY_MS;
                  return (
                    <Pressable
                      key={q.label}
                      onPress={() => setDueDateMs(Date.now() + q.days * DAY_MS)}
                      style={[styles.presetChip, active && styles.presetChipActive]}
                    >
                      <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>In {q.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable onPress={() => setUseCustomDate(true)}>
                <Text style={styles.customDateLink}>Pick an exact date instead</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.dateRow}>
                <TextInput
                  value={customMonth}
                  onChangeText={setCustomMonth}
                  placeholder="MM"
                  placeholderTextColor={colors.brownLight}
                  keyboardType="number-pad"
                  maxLength={2}
                  style={[styles.input, styles.dateInput]}
                />
                <TextInput
                  value={customDay}
                  onChangeText={setCustomDay}
                  placeholder="DD"
                  placeholderTextColor={colors.brownLight}
                  keyboardType="number-pad"
                  maxLength={2}
                  style={[styles.input, styles.dateInput]}
                />
                <TextInput
                  value={customYear}
                  onChangeText={setCustomYear}
                  placeholder="YYYY"
                  placeholderTextColor={colors.brownLight}
                  keyboardType="number-pad"
                  maxLength={4}
                  style={[styles.input, styles.dateInputYear]}
                />
              </View>
              <Pressable onPress={() => setUseCustomDate(false)}>
                <Text style={styles.customDateLink}>Use a quick pick instead</Text>
              </Pressable>
            </>
          )}

          {isAppointment && (
            <>
              <View style={styles.dateRow}>
                <TextInput
                  value={timeHour}
                  onChangeText={setTimeHour}
                  placeholder="HH"
                  placeholderTextColor={colors.brownLight}
                  keyboardType="number-pad"
                  maxLength={2}
                  style={[styles.input, styles.dateInput]}
                />
                <TextInput
                  value={timeMinute}
                  onChangeText={setTimeMinute}
                  placeholder="MM"
                  placeholderTextColor={colors.brownLight}
                  keyboardType="number-pad"
                  maxLength={2}
                  style={[styles.input, styles.dateInput]}
                />
                {(['AM', 'PM'] as const).map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setTimeMeridiem(m)}
                    style={[styles.presetChip, timeMeridiem === m && styles.presetChipActive]}
                  >
                    <Text style={[styles.presetChipText, timeMeridiem === m && styles.presetChipTextActive]}>{m}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={location}
                onChangeText={setLocation}
                placeholder="Where (optional) — e.g. Main St Vet"
                placeholderTextColor={colors.brownLight}
                maxLength={120}
                returnKeyType="done"
                style={styles.input}
              />
            </>
          )}

          {preset.recurrenceDays && !isMed && (
            <Pressable style={styles.repeatsRow} onPress={() => setRepeats((v) => !v)}>
              <View style={[styles.checkbox, repeats && styles.checkboxChecked]}>
                {repeats && <Glyph name="check-bold" size={13} color={colors.cream} />}
              </View>
              <Text style={styles.repeatsText}>Repeats</Text>
            </Pressable>
          )}

          {error && <Text style={styles.errorText}>{error}</Text>}

          <Pressable style={[styles.submitBtn, saving && { opacity: 0.6 }]} onPress={handleAdd} disabled={saving}>
            <Text style={styles.submitText}>{saving ? 'Saving…' : 'Add reminder'}</Text>
          </Pressable>
        </View>
      )}

      {sorted.length === 0 && !showAdd && (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Nothing due yet. Add your first reminder.</Text>
        </View>
      )}

      {sorted.map((r) => {
        const due = dueLabel(r.dueDate);
        const busy = busyId === r.id;
        const hasStreak = !!r.recurrenceDays && (r.currentStreak ?? 0) >= 2;
        const med = r.type === 'medication';
        // A daily dose ticked off today stays ticked until tomorrow, so a
        // second tap can't skip a day ahead.
        const givenToday = med && isSameLocalDay(r.lastCompletedAt);
        return (
          <View key={r.id} style={styles.row}>
            {/* Streak celebration — a real, honest count (consecutive
                on-time completions of THIS recurring reminder, tracked
                forward from when currentStreak shipped), not a vanity
                number. Only fires on the completion that reaches 2+. */}
            {celebrateId === r.id && (
              <Animated.View
                style={[styles.celebrateOverlay, { opacity: celebrateOpacity }]}
                pointerEvents="none"
              >
                <Glyph name="paw" size={30} />
              </Animated.View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{r.label}</Text>
              <Text style={[styles.rowDue, due.urgent && styles.rowDueUrgent]}>
                {med
                  ? givenToday
                    ? `Given today ✓ · next at ${formatDoseTime(r.dueDate)}`
                    : `${due.text} · ${formatDoseTime(r.dueDate)}`
                  : `${due.text}${r.time ? ` · ${formatPlaydateClock(parsePlaydateTime(r.time) ?? 0)}` : ''}${r.recurrenceDays ? ' · repeats' : ''}`}
                {hasStreak && <Text style={styles.streakText}>  · {r.currentStreak}{med ? ' days' : ''} in a row</Text>}
              </Text>
              {r.location && <Text style={styles.rowLocation}>{r.location}</Text>}
            </View>
            {APPOINTMENT_REMINDER_TYPES.includes(r.type) && (
              <Pressable onPress={() => handleAddToCalendar(r)} hitSlop={8} accessibilityLabel={`Add ${r.label} to calendar`}>
                <Glyph name="calendar" size={18} />
              </Pressable>
            )}
            <Pressable
              onPress={() => handleComplete(r)}
              disabled={busy || givenToday}
              accessibilityLabel={med ? `Mark ${r.label} as given` : `Mark ${r.label} as done`}
              style={[styles.doneBtn, (busy || givenToday) && { opacity: 0.5 }]}
            >
              <Text style={styles.doneBtnText}>{med ? 'Given' : 'Done'}</Text>
            </Pressable>
            <Pressable onPress={() => handleDelete(r)} disabled={busy} hitSlop={8} style={styles.deleteBtn}>
              <Text style={styles.deleteBtnText}>×</Text>
            </Pressable>
          </View>
        );
      })}
      {removedOne && onPassedAway ? (
        <Pressable accessibilityRole="button" onPress={onPassedAway} style={styles.passedRow}>
          <Text style={styles.passedText}>Stopping these because {dogName} passed away?</Text>
        </Pressable>
      ) : null}
      {!showAdd && quickAdd.length > 0 && (
        <View style={styles.quickAdd}>
          <Text style={styles.quickAddLabel}>Quick add</Text>
          <View style={styles.chipRow}>
            {quickAdd.map((p) => (
              <Pressable
                key={p.type}
                onPress={() => startQuickAdd(p.type)}
                accessibilityRole="button"
                accessibilityLabel={`Add a ${p.label} reminder`}
                style={[styles.presetChip, styles.quickChip]}
              >
                <Text style={styles.presetChipText}>+ {p.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.cream,
    borderRadius: radius.xl,
    overflow: 'hidden',
    marginBottom: 16,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.creamDark,
  },
  title: { fontFamily: fonts.black, fontSize: 14, color: colors.brown },
  subtitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid, marginTop: 2 },
  addLink: { fontFamily: fonts.black, fontSize: 13, color: colors.rose },
  addForm: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.creamDark,
    backgroundColor: colors.creamDark,
    gap: 10,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  presetChip: {
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.cream,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  presetChipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  presetChipText: { fontFamily: fonts.bold, fontSize: 12, color: colors.brown },
  presetChipTextActive: { color: colors.cream },
  quickAdd: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.creamDark, gap: 8 },
  quickAddLabel: { fontFamily: fonts.black, fontSize: 12, color: colors.brownMid },
  quickChip: { borderStyle: 'dashed' },
  input: {
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.cream,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brown,
  },
  helpText: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid },
  dateRow: { flexDirection: 'row', gap: 8 },
  dateInput: { width: 56, textAlign: 'center' },
  dateInputYear: { width: 76, textAlign: 'center' },
  customDateLink: { fontFamily: fonts.bold, fontSize: 12, color: colors.rose, textDecorationLine: 'underline' },
  repeatsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: {
    width: 18, height: 18, borderRadius: 4, borderWidth: 2, borderColor: colors.ink,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cream,
  },
  checkboxChecked: { backgroundColor: colors.ink, borderColor: colors.ink },
  checkboxMark: { color: colors.cream, fontSize: 12, fontFamily: fonts.black },
  repeatsText: { fontFamily: fonts.bold, fontSize: 13, color: colors.brownMid },
  errorText: { fontFamily: fonts.bold, fontSize: 12, color: colors.danger },
  submitBtn: { ...secondaryButton, borderRadius: radius.full, paddingVertical: 11, alignItems: 'center' },
  submitText: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  empty: { padding: 20, alignItems: 'center' },
  emptyText: { fontFamily: fonts.bold, fontSize: 13, color: colors.brownMid, textAlign: 'center' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: colors.creamDark,
    position: 'relative', overflow: 'hidden',
  },
  rowLabel: { fontFamily: fonts.bold, fontSize: 13, color: colors.brown },
  rowDue: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid, marginTop: 2 },
  rowDueUrgent: { color: colors.danger, fontFamily: fonts.black },
  rowLocation: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownLight, marginTop: 1 },
  streakText: { fontFamily: fonts.black, color: colors.ink },
  celebrateOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,249,236,0.94)', zIndex: 10,
  },
  celebrateText: { fontSize: 20 },
  doneBtn: {
    backgroundColor: colors.cream, borderWidth: 2, borderColor: colors.ink, borderBottomWidth: 4,
    borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7,
  },
  doneBtnText: { fontFamily: fonts.black, fontSize: 12, color: colors.ink },
  deleteBtn: { paddingHorizontal: 4 },
  passedRow: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  passedText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.brownMid, textDecorationLine: 'underline' },
  deleteBtnText: { fontSize: 18, color: colors.brownMid },
});
