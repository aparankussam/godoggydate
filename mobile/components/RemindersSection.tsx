// mobile/components/RemindersSection.tsx
// Mirrors web/components/RemindersSection.tsx — Cadence. The rules behind the
// form and list live in shared/reminderForm.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import DatePickButton from './DatePickButton';
import { colors, fonts, radius, secondaryButton } from '../constants/theme';
import { Glyph } from './pack/kit';
import { REMINDER_PRESETS, completeReminder, createReminder, deleteReminder, updateReminder } from '../lib/reminders';
import type { Reminder, ReminderType } from '../../shared/types';
import { APPOINTMENT_REMINDER_TYPES } from '../../shared/types';
// Wording lives in shared/dates.ts's reminderDueLabel so the same reminder
// can't describe itself two different ways across tabs or platforms.
import { REMINDER_MAX_YEARS_AHEAD, formatDoseTime, isSameLocalDay, reminderDueLabel } from '../../shared/dates';
import {
  createFields,
  draftFromReminder,
  draftProblem,
  editPatch,
  groupReminders,
  newDraft,
  reminderClock,
  repeatLabel,
  shortcutDate,
  summarySentence,
  withPreset,
  presetHint,
  type ReminderDraft,
  type ShortcutId,
} from '../../shared/reminderForm';
import type { ReminderRepeat, RepeatUnit } from '../../shared/reminderSchedule';
import { formatPlaydateClock, parsePlaydateTime } from '../../shared/playdates';
import { askForMedAlarms, syncMedAlarms } from '../lib/medAlarms';
import { trackEvent } from '../lib/analytics';

interface Props {
  dogId: string;
  reminders: Reminder[];
  dogName?: string;
  /** Memorial mode: the list stays, the phone stops pinging. */
  memorial?: boolean;
}

const SHORTCUTS: { id: ShortcutId; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'week', label: 'In a week' },
  { id: 'month', label: 'In a month' },
];

const REPEATS: { label: string; repeat: ReminderRepeat | null }[] = [
  { label: 'Never', repeat: null },
  { label: 'Daily', repeat: { every: 1, unit: 'day' } },
  { label: 'Weekly', repeat: { every: 1, unit: 'week' } },
  { label: 'Every 15 days', repeat: { every: 15, unit: 'day' } },
  { label: 'Monthly', repeat: { every: 1, unit: 'month' } },
  { label: 'Yearly', repeat: { every: 1, unit: 'year' } },
];

const UNITS: RepeatUnit[] = ['day', 'week', 'month', 'year'];

const sameRepeat = (a: ReminderRepeat | null, b: ReminderRepeat | null) => a?.every === b?.every && a?.unit === b?.unit;

// A draft holds YYYY-MM-DD; the picker speaks MM/DD/YYYY.
const toUsDate = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8)}/${iso.slice(0, 4)}`;
const fromUsDate = (us: string) => `${us.slice(6)}-${us.slice(0, 2)}-${us.slice(3, 5)}`;

// The usual ones, offered as one-tap starters (never pre-made: a fake due date could be trusted).
const QUICK_ADD_TYPES: ReminderType[] = ['heartworm', 'flea_tick', 'rabies', 'vet_visit', 'microchip_check', 'grooming'];

function Chip({ label, on, onPress, dashed, accessibilityLabel }: {
  label: string;
  on?: boolean;
  onPress: () => void;
  dashed?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={3}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      accessibilityLabel={accessibilityLabel}
      style={[styles.presetChip, on && styles.presetChipActive, dashed && styles.quickChip]}
    >
      <Text style={[styles.presetChipText, on && styles.presetChipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export default function RemindersSection({ dogId, reminders, dogName, memorial }: Props) {
  // One form for add and edit. `initial` is the draft as opened; editingId is
  // null for a new reminder. `atEnd` opens it where Quick add was tapped.
  const [form, setForm] = useState<{ draft: ReminderDraft; initial: ReminderDraft; editingId: string | null; atEnd?: boolean } | null>(null);
  const [customRepeat, setCustomRepeat] = useState(false);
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

  function openForm(next: ReminderDraft, editingId: string | null, atEnd?: boolean) {
    setForm({ draft: next, initial: next, editingId, atEnd });
    setCustomRepeat(false);
    setError(null);
  }

  function change(patch: Partial<ReminderDraft>) {
    setForm((f) => f && { ...f, draft: { ...f.draft, ...patch } });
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

  // The latest copy of the reminder being edited. If it is gone (deleted, or a one-time Done), so is the form.
  const editing = reminders.find((r) => r.id === form?.editingId);
  const open = form && (!form.editingId || editing) ? form : null;
  const draft = open?.draft;
  const preset = REMINDER_PRESETS.find((p) => p.type === draft?.type);
  const hint = draft && preset ? presetHint(preset, draft) : null;
  const isMed = draft?.type === 'medication';
  const showCustom = !!draft && (customRepeat || !REPEATS.some((o) => sameRepeat(o.repeat, draft.repeat)));
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const summary = open ? summarySentence(open.draft, zone, Date.now(), editing ? { r: editing, initial: open.initial } : undefined) : '';
  const groups = groupReminders(reminders);

  async function handleAddToCalendar(r: Reminder) {
    trackEvent('reminder_calendar', { type: r.type, method: 'share' });
    const minutes = parsePlaydateTime(reminderClock(r));
    const due = reminderDueLabel(r.dueDate).text;
    const when = minutes !== null ? `${due} at ${formatPlaydateClock(minutes)}` : due;
    const lines = [r.label, when, r.location].filter(Boolean);
    try {
      await Share.share({ message: lines.join('\n') });
    } catch {
      // A dismissed share sheet isn't an error worth showing.
    }
  }

  async function handleSave() {
    if (!open) return;
    const problem = draftProblem(open.draft, editing ? open.initial : null);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Ask before saving, so the list update that follows can schedule the ping.
      if (open.draft.type === 'medication') await askForMedAlarms();
      if (editing) {
        const patch = editPatch(editing, open.initial, open.draft, zone);
        if (Object.keys(patch).length) await updateReminder(dogId, editing.id, patch);
      } else {
        await createReminder(dogId, createFields(open.draft, zone));
      }
      // The user may have cancelled and opened another form meanwhile.
      setForm((f) => (f?.initial === open.initial ? null : f));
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
    } catch {
      // Non-critical — the reminder just stays as-is, user can retry.
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(reminder: Reminder) {
    setBusyId(reminder.id);
    try {
      await deleteReminder(dogId, reminder.id);
    } catch {
      setBusyId(null);
    }
  }

  const formView = open && draft ? (
    <View key="form" style={styles.addForm}>
      <Text style={styles.formTitle} accessibilityRole="header">
        {open.editingId ? 'Edit reminder' : `New reminder for ${dogName || 'your dog'}`}
      </Text>
      <Text style={styles.fieldLabel}>What is it?</Text>
      <View style={styles.chipRow}>
        {REMINDER_PRESETS.map((p) => (
          <Chip
            key={p.type}
            label={p.label}
            on={draft.type === p.type}
            onPress={() => {
              // Tapping the chosen one again must not wipe a typed name.
              if (p.type === draft.type) return;
              change(withPreset(draft, p));
              setCustomRepeat(false);
            }}
          />
        ))}
      </View>
      {hint && <Text style={styles.helpText}>{hint}</Text>}

      <Text style={styles.fieldLabel}>{isMed ? 'Medicine name' : 'Name'}</Text>
      <TextInput
        value={draft.label}
        onChangeText={(label) => change({ label })}
        placeholder={isMed ? 'e.g. Apoquel, 1 tablet' : 'e.g. Refill anxiety meds'}
        placeholderTextColor={colors.brownLight}
        accessibilityLabel={isMed ? 'Medicine name' : 'Name'}
        maxLength={isMed ? 60 : 80}
        returnKeyType="done"
        style={styles.input}
      />

      <Text style={styles.fieldLabel}>Date</Text>
      <DatePickButton
        label="Date"
        value={toUsDate(draft.date)}
        text={toUsDate(draft.date)}
        max={new Date(new Date().getFullYear() + REMINDER_MAX_YEARS_AHEAD, new Date().getMonth(), new Date().getDate())}
        onPick={(us) => change({ date: fromUsDate(us) })}
      />
      <View style={styles.chipRow}>
        {SHORTCUTS.map((q) => (
          <Chip key={q.id} label={q.label} on={draft.date === shortcutDate(q.id)} onPress={() => change({ date: shortcutDate(q.id) })} />
        ))}
      </View>

      <Text style={styles.fieldLabel}>Time</Text>
      <DatePickButton
        label="Time"
        mode="time"
        value={draft.time}
        text={formatPlaydateClock(parsePlaydateTime(draft.time) ?? 0)}
        onPick={(time) => change({ time })}
      />

      {!isMed && (
        <>
          <Text style={styles.fieldLabel}>Repeat</Text>
          <View style={styles.chipRow}>
            {REPEATS.map((o) => (
              <Chip
                key={o.label}
                label={o.label}
                on={!showCustom && sameRepeat(o.repeat, draft.repeat)}
                onPress={() => {
                  change({ repeat: o.repeat });
                  setCustomRepeat(false);
                }}
              />
            ))}
            <Chip
              label="Custom"
              on={showCustom}
              onPress={() => {
                change({ repeat: draft.repeat ?? { every: 1, unit: 'day' } });
                setCustomRepeat(true);
              }}
            />
          </View>
          {showCustom && draft.repeat && (
            <View style={styles.chipRow}>
              <View style={styles.everyRow}>
                <Text style={styles.fieldLabel}>Every</Text>
                <TextInput
                  value={String(draft.repeat.every || '')}
                  onChangeText={(n) => {
                    change({ repeat: { ...draft.repeat!, every: Number(n.replace(/\D/g, '')) } });
                    setCustomRepeat(true);
                  }}
                  accessibilityLabel="Repeat every"
                  keyboardType="number-pad"
                  maxLength={3}
                  style={[styles.input, styles.everyInput]}
                />
              </View>
              {UNITS.map((u) => (
                <Chip
                  key={u}
                  label={`${u}s`}
                  on={draft.repeat?.unit === u}
                  onPress={() => {
                    change({ repeat: { ...draft.repeat!, unit: u } });
                    setCustomRepeat(true);
                  }}
                />
              ))}
            </View>
          )}
        </>
      )}

      {APPOINTMENT_REMINDER_TYPES.includes(draft.type) && (
        <>
          <Text style={styles.fieldLabel}>Location</Text>
          <TextInput
            value={draft.location}
            onChangeText={(location) => change({ location })}
            placeholder="Where (optional)"
            placeholderTextColor={colors.brownLight}
            accessibilityLabel="Location"
            maxLength={120}
            returnKeyType="done"
            style={styles.input}
          />
        </>
      )}

      {summary ? <Text style={styles.summary} accessibilityLiveRegion="polite">{summary}</Text> : null}
      {error && <Text style={styles.errorText} accessibilityRole="alert">{error}</Text>}

      <Pressable
        style={[styles.submitBtn, saving && { opacity: 0.6 }]}
        onPress={handleSave}
        disabled={saving}
        accessibilityRole="button"
      >
        <Text style={styles.submitText}>{saving ? 'Saving…' : 'Save reminder'}</Text>
      </Pressable>
      <Pressable style={styles.cancelBtn} onPress={() => setForm(null)} accessibilityRole="button">
        <Text style={styles.cancelText}>Cancel</Text>
      </Pressable>
    </View>
  ) : null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Reminders</Text>
          <Text style={styles.subtitle}>Sorted by what needs you first.</Text>
        </View>
        {!open && (
          <Pressable onPress={() => openForm(newDraft(REMINDER_PRESETS[0]), null)} hitSlop={12} accessibilityRole="button">
            <Text style={styles.addLink}>+ Add reminder</Text>
          </Pressable>
        )}
      </View>

      {open && !open.editingId && !open.atEnd ? formView : null}

      {reminders.length === 0 && !open && (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Nothing due yet. Add your first reminder.</Text>
        </View>
      )}

      {groups.map((group) => (
        <View key={group.title}>
          <Text style={styles.groupTitle} accessibilityRole="header">{group.title}</Text>
          {group.items.map((r) => {
            // The edit form takes its row's place, so it opens where the tap was.
            if (open?.editingId === r.id) return formView;
            const due = reminderDueLabel(r.dueDate);
            const clock = parsePlaydateTime(reminderClock(r));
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
                <View style={styles.rowText}>
                  <Text style={styles.rowLabel}>{r.label}</Text>
                  <Text style={[styles.rowDue, due.urgent && styles.rowDueUrgent]}>
                    {givenToday
                      ? `Given today ✓ · next at ${formatDoseTime(r.dueDate)}`
                      : [due.text, clock === null ? '' : formatPlaydateClock(clock), repeatLabel(r)].filter(Boolean).join(' · ')}
                    {hasStreak && <Text style={styles.streakText}>  · {r.currentStreak}{med ? ' days' : ''} in a row</Text>}
                  </Text>
                  {r.location && <Text style={styles.rowLocation}>{r.location}</Text>}
                </View>
                <View style={styles.rowActions}>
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
                  <Pressable
                    onPress={() => openForm(draftFromReminder(r), r.id)}
                    disabled={busy || saving}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${r.label}`}
                    style={(busy || saving) && { opacity: 0.5 }}
                  >
                    <Text style={styles.editText}>Edit</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleDelete(r)}
                    disabled={busy}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${r.label}`}
                    style={styles.deleteBtn}
                  >
                    <Text style={styles.deleteBtnText}>×</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      ))}
      {open && !open.editingId && open.atEnd ? formView : null}
      {!open && quickAdd.length > 0 && (
        <View style={styles.quickAdd}>
          <Text style={styles.quickAddLabel}>Quick add</Text>
          <View style={styles.chipRow}>
            {quickAdd.map((p) => (
              <Chip
                key={p.type}
                label={`+ ${p.label}`}
                dashed
                accessibilityLabel={`Add a ${p.label} reminder`}
                onPress={() => openForm(newDraft(p), null, true)}
              />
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
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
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
  formTitle: { fontFamily: fonts.black, fontSize: 14, color: colors.brown },
  fieldLabel: { fontFamily: fonts.black, fontSize: 12, color: colors.brownMid },
  everyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: 4 },
  everyInput: { width: 64, textAlign: 'center' },
  summary: { fontFamily: fonts.bold, fontSize: 12, color: colors.brown },
  cancelBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontFamily: fonts.black, fontSize: 14, color: colors.brown },
  groupTitle: {
    fontFamily: fonts.black, fontSize: 12, color: colors.brownMid, textTransform: 'uppercase',
    paddingHorizontal: 16, paddingTop: 12,
  },
  errorText: { fontFamily: fonts.bold, fontSize: 12, color: colors.danger },
  submitBtn: { ...secondaryButton, borderRadius: radius.full, paddingVertical: 11, alignItems: 'center' },
  submitText: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  empty: { padding: 20, alignItems: 'center' },
  emptyText: { fontFamily: fonts.bold, fontSize: 13, color: colors.brownMid, textAlign: 'center' },
  row: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: colors.creamDark,
    position: 'relative', overflow: 'hidden',
  },
  rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 160 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginLeft: 'auto' },
  editText: { fontFamily: fonts.black, fontSize: 12, color: colors.ink, textDecorationLine: 'underline' },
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
  doneBtn: {
    backgroundColor: colors.cream, borderWidth: 2, borderColor: colors.ink, borderBottomWidth: 4,
    borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7,
  },
  doneBtnText: { fontFamily: fonts.black, fontSize: 12, color: colors.ink },
  deleteBtn: { paddingHorizontal: 4 },
  deleteBtnText: { fontSize: 18, color: colors.brownMid },
});
