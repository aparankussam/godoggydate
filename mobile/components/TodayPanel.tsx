// mobile/components/TodayPanel.tsx
// The reminder line on Discover (landing screen and above the cards): shown only
// when a reminder is due today or overdue, with Done. Everything else about
// reminders lives on the Pupfile. Mirrors web/components/TodayPanel.tsx.

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../constants/theme';
import { completeReminder, onReminders } from '../lib/reminders';
import { trackEvent } from '../lib/analytics';
import type { Reminder } from '../../shared/types';
import { reminderDueLabel } from '../../shared/dates';

export default function TodayPanel({ dogId }: { dogId: string }) {
  // null = the first snapshot hasn't landed yet (distinct from "no reminders").
  const [reminders, setReminders] = useState<Reminder[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ label: string; streak: number | null } | null>(null);

  useEffect(() => {
    if (!dogId) return;
    setReminders(null);
    return onReminders(dogId, setReminders);
  }, [dogId]);

  // The completion confirmation is the last thing keeping the strip mounted
  // when it was the last due item, so it clears itself rather than lingering.
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), 4000);
    return () => clearTimeout(timer);
  }, [done]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(timer);
  }, [error]);

  const now = Date.now();
  // reminderDueLabel counts whole local calendar days — the same rule
  // completeReminder uses to judge on-time — and owns the wording.
  const due = (reminders ?? [])
    .map((reminder) => ({ reminder, label: reminderDueLabel(reminder.dueDate, now) }))
    .filter((entry) => entry.label.days <= 0)
    .sort((a, b) => a.reminder.dueDate - b.reminder.dueDate);

  async function handleComplete(reminder: Reminder) {
    setBusyId(reminder.id);
    setError(null);
    try {
      const result = await completeReminder(dogId, reminder);
      // completeReminder returns null for one-time reminders (it deletes them)
      // and the freshly computed streak for recurring ones. That returned
      // number is the only streak shown — never a stored count.
      setDone({ label: reminder.label, streak: result?.streak ?? null });
      trackEvent('reminder_completed', { source: 'today_strip', type: reminder.type });
    } catch {
      setError('Could not mark that done. Check your connection and try again.');
    } finally {
      setBusyId(null);
    }
  }

  const doneLine = done
    ? done.streak !== null && done.streak >= 2
      // Only a real streak (2+ consecutive on-time completions of THIS
      // reminder) is worth saying out loud.
      ? `${done.label} done · ${done.streak} in a row`
      : `${done.label} done.`
    : null;

  // Never flash a bar in and out while the snapshot loads.
  if (reminders === null) return null;
  const first = due[0];
  if (!first && !doneLine && !error) return null;

  return (
    <View style={styles.strip}>
      <Text style={styles.stripText} numberOfLines={1} accessibilityLiveRegion="polite">
        {doneLine ?? error ?? (
          <>
            <Text style={styles.stripDue}>{first.label.text}</Text>
            {` · ${first.reminder.label}`}
            {due.length > 1 ? ` · +${due.length - 1} more` : ''}
          </>
        )}
      </Text>
      {!doneLine && first && (
        <Pressable
          onPress={() => handleComplete(first.reminder)}
          disabled={busyId === first.reminder.id}
          style={[styles.doneBtn, busyId === first.reminder.id && styles.doneBtnBusy]}
          accessibilityRole="button"
          accessibilityLabel={`Mark ${first.reminder.label} done`}
        >
          <Text style={styles.doneBtnText}>{busyId === first.reminder.id ? '…' : 'Done'}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Done button — a small paper button with a hard edge.
  doneBtn: {
    minHeight: 44,
    minWidth: 60,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderBottomWidth: 4,
    borderRadius: 999,
    paddingHorizontal: 12,
  },
  doneBtnBusy: { opacity: 0.5 },
  doneBtnText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },

  // Strip — one calm line above a live deck.
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 14,
    marginTop: 2,
    marginBottom: 6,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderLeftWidth: 6,
  },
  stripText: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  stripDue: { fontFamily: fonts.black },
});
