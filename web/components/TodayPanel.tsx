'use client';
// web/components/TodayPanel.tsx
// The reminder line on Discover (landing screen and above the cards): shown only
// when a reminder is due today or overdue, with Done. Everything else about
// reminders lives on the Pupfile. Mirrors mobile/components/TodayPanel.tsx.

import { useEffect, useState } from 'react';
import { completeReminder, onReminders } from '../lib/reminders';
import { trackEvent } from '../lib/analytics';
import { isSameLocalDay, reminderDueLabel } from '../../shared/dates';
import type { Reminder } from '../../shared/types';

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

  // The completion confirmation is the last thing keeping the panel mounted
  // when it was the last due item, so it clears itself rather than lingering.
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), 4000);
    return () => clearTimeout(timer);
  }, [done]);

  // The strip has one line to work with, so a failed write would otherwise sit
  // on top of what's actually due until the next attempt.
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(timer);
  }, [error]);

  const now = Date.now();
  const due = (reminders ?? [])
    // A dose already given today has nothing left to tick until tomorrow.
    .filter((r) => !(r.type === 'medication' && isSameLocalDay(r.lastCompletedAt, now)))
    .filter((r) => reminderDueLabel(r.dueDate, now).days <= 0)
    .sort((a, b) => a.dueDate - b.dueDate);

  async function handleComplete(reminder: Reminder) {
    setBusyId(reminder.id);
    setError(null);
    try {
      const result = await completeReminder(dogId, reminder);
      // completeReminder returns null for one-time reminders (it deletes them)
      // and the freshly computed streak for recurring ones. That returned
      // number is the only streak we display — never a stored count.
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
      ? `${done.label} done · 🔥 ${done.streak} in a row`
      : `${done.label} done.`
    : null;

  // Never flash a bar in and out while the snapshot loads.
  if (reminders === null) return null;
  const first = due[0];
  if (!first && !doneLine && !error) return null;

  return (
    <div className="mx-auto mb-2 flex w-full max-w-[34rem] items-center justify-between gap-3 rounded-xl border-2 border-brown border-l-[7px] border-l-amber-spine bg-cream px-3 py-1">
      <p role="status" className="min-w-0 flex-1 truncate py-2 text-left text-[13px] font-bold text-brown">
        {doneLine ?? error ?? (
          <>
            <span className="font-black">{reminderDueLabel(first.dueDate).text}</span>
            {` · ${first.label}`}
            {due.length > 1 && ` · +${due.length - 1} more`}
          </>
        )}
      </p>
      {!doneLine && first && (
        <button
          type="button"
          onClick={() => handleComplete(first)}
          disabled={busyId === first.id}
          aria-label={`Mark ${first.label} done`}
          className="btn-secondary min-h-[44px] shrink-0 px-4 py-1 text-[13px] disabled:opacity-50"
        >
          {busyId === first.id ? '…' : 'Done'}
        </button>
      )}
    </div>
  );
}
