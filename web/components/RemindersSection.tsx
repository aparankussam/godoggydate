'use client';
import { formatDoseTime, isSameLocalDay, nextDoseAt, reminderDueDateProblem, reminderDueLabel } from '../../shared/dates';
// web/components/RemindersSection.tsx
// Cadence — a calendar for the dog-care dates nobody holds in their head.
// The one feature this week's strategy research identified as genuinely
// recurring (everything else proposed was a one-shot document generator in
// a subscription costume). Free for now — see reminders.ts for the data
// layer and firestore.rules for the owner-only guard.

import { useMemo, useState } from 'react';
import { REMINDER_PRESETS, completeReminder, createReminder, deleteReminder } from '../lib/reminders';
import type { Reminder, ReminderType } from '../../shared/types';
import { APPOINTMENT_REMINDER_TYPES } from '../../shared/types';
import { buildReminderIcs, formatPlaydateClock, parsePlaydateTime, reminderIcsFileName } from '../../shared/playdates';

interface Props {
  dogId: string;
  reminders: Reminder[];
  /** Owner only: offered after a reminder is removed, in case that is why. */
  dogName?: string;
  onPassedAway?: () => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Wording lives in shared/dates.ts's reminderDueLabel so the same reminder
// can't describe itself two different ways across tabs or platforms.
const dueLabel = reminderDueLabel;

function toDateInputValue(ms: number): string {
  const d = new Date(ms);
  const tzOffsetMs = d.getTimezoneOffset() * 60 * 1000;
  return new Date(ms - tzOffsetMs).toISOString().slice(0, 10);
}

function downloadTextFile(fileName: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// The usual ones, offered as one-tap starters (never pre-made: a fake due date could be trusted).
const QUICK_ADD_TYPES: ReminderType[] = ['heartworm', 'flea_tick', 'rabies', 'vet_visit', 'microchip_check', 'grooming'];

export default function RemindersSection({ dogId, reminders, dogName, onPassedAway }: Props) {
  const [removedOne, setRemovedOne] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [presetType, setPresetType] = useState<ReminderType>('heartworm');
  const [customLabel, setCustomLabel] = useState('');
  const [dueDateInput, setDueDateInput] = useState(toDateInputValue(Date.now() + 30 * DAY_MS));
  const [timeInput, setTimeInput] = useState('');
  const [locationInput, setLocationInput] = useState('');
  const [repeats, setRepeats] = useState(true);
  const [doseTime, setDoseTime] = useState('08:00');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [celebrateId, setCelebrateId] = useState<string | null>(null);

  const isMed = presetType === 'medication';
  const preset = useMemo(() => REMINDER_PRESETS.find((p) => p.type === presetType) ?? REMINDER_PRESETS[0], [presetType]);
  const isAppointment = APPOINTMENT_REMINDER_TYPES.includes(presetType);

  const sorted = useMemo(() => [...reminders].sort((a, b) => a.dueDate - b.dueDate), [reminders]);
  // One-tap starters for the usual ones, so people see what a reminder can be. Hidden once the dog has one.
  const quickAdd = useMemo(
    () => QUICK_ADD_TYPES.filter((t) => !reminders.some((r) => r.type === t)).map((t) => REMINDER_PRESETS.find((p) => p.type === t)!).filter(Boolean),
    [reminders],
  );

  function startQuickAdd(type: ReminderType) {
    setPresetType(type);
    setRepeats(true);
    setError(null);
    setShowAdd(true);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const label = presetType === 'custom' || isMed ? customLabel.trim() : preset.defaultLabel;
    if (!label) {
      setError(isMed ? 'Name the medicine' : 'Give it a name');
      return;
    }
    const [hour, minute] = doseTime.split(':').map(Number);
    if (isMed && !doseTime) {
      setError('Pick a time');
      return;
    }
    const dueDate = isMed ? nextDoseAt(hour, minute) : new Date(`${dueDateInput}T12:00:00`).getTime();
    const dateProblem = reminderDueDateProblem(dueDate);
    if (dateProblem) {
      setError(dateProblem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createReminder(dogId, {
        label,
        type: presetType,
        dueDate,
        time: isAppointment ? timeInput : undefined,
        location: isAppointment ? locationInput : undefined,
        recurrenceDays: repeats || isMed ? preset.recurrenceDays : undefined,
      });
      setShowAdd(false);
      setCustomLabel('');
      setTimeInput('');
      setLocationInput('');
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
        setTimeout(() => setCelebrateId(null), 1400);
      }
    } catch {
      // Non-critical — the reminder just stays as-is, user can retry.
    } finally {
      setBusyId(null);
    }
  }

  function handleAddToCalendar(reminder: Reminder) {
    const ics = buildReminderIcs(reminder, { dogName: dogName ?? '' });
    downloadTextFile(reminderIcsFileName(reminder.label), 'text/calendar;charset=utf-8', ics);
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
    <div className="card rounded-[1.8rem] overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex items-center justify-between">
        <div>
          <p className="text-sm font-bold text-brown">Reminders</p>
          <p className="text-xs text-brown-mid">The dates nobody holds in their head</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="-my-3 -mr-2 px-2 py-3 text-xs font-bold text-brown hover:text-brown/80 transition-colors"
        >
          {showAdd ? 'Cancel' : '+ Add reminder'}
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="px-4 py-3 border-b border-border bg-cream-dark/40 flex flex-col gap-2.5">
          {/* Chips, as in the app: every kind of reminder visible at once. */}
          <div role="radiogroup" aria-label="Reminder type" className="flex flex-wrap gap-1.5">
            {REMINDER_PRESETS.map((p) => (
              <button
                key={p.type}
                type="button"
                role="radio"
                aria-checked={presetType === p.type}
                onClick={() => setPresetType(p.type)}
                className={`min-h-[36px] rounded-full border-2 border-brown px-3 text-xs font-bold ${
                  presetType === p.type ? 'bg-brown text-cream' : 'bg-cream text-brown'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {(presetType === 'custom' || isMed) && (
            <input
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder={isMed ? 'e.g. Apoquel, 1 tablet' : 'e.g. Refill anxiety meds'}
              aria-label={isMed ? 'Medicine name' : 'Reminder name'}
              maxLength={isMed ? 60 : 80}
              className="rounded-xl border-2 border-brown bg-cream px-3 py-2 text-sm text-brown"
            />
          )}
          {isMed ? (
            <label className="flex items-center gap-2 text-xs font-bold text-brown-mid">
              Time
              <input
                type="time"
                value={doseTime}
                onChange={(e) => setDoseTime(e.target.value)}
                className="flex-1 rounded-xl border-2 border-brown bg-cream px-3 py-2 text-sm text-brown"
              />
            </label>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dueDateInput}
                onChange={(e) => setDueDateInput(e.target.value)}
                aria-label="Due date"
                className="rounded-xl border-2 border-brown bg-cream px-3 py-2 text-sm text-brown flex-1"
              />
              {preset.recurrenceDays && (
                <label className="flex items-center gap-1.5 text-xs text-brown-mid whitespace-nowrap">
                  <input type="checkbox" checked={repeats} onChange={(e) => setRepeats(e.target.checked)} />
                  Repeats
                </label>
              )}
            </div>
          )}
          {isAppointment && (
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={timeInput}
                onChange={(e) => setTimeInput(e.target.value)}
                aria-label="Appointment time (optional)"
                className="rounded-xl border-2 border-brown bg-cream px-3 py-2 text-sm text-brown"
              />
              <input
                type="text"
                value={locationInput}
                onChange={(e) => setLocationInput(e.target.value)}
                placeholder="Where (optional) — e.g. Main St Vet"
                aria-label="Appointment place (optional)"
                maxLength={120}
                className="min-w-0 rounded-xl border-2 border-brown bg-cream px-3 py-2 text-sm text-brown flex-1"
              />
            </div>
          )}
          <p className="text-xs text-brown-mid">{preset.helpText}</p>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <button
            type="submit"
            disabled={saving}
            className="btn-secondary py-2 text-sm disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Add reminder'}
          </button>
        </form>
      )}

      {sorted.length === 0 && !showAdd && (
        <div className="px-4 pt-5 pb-2 text-center">
          <p className="text-sm text-brown-mid">Nothing due yet. Add your first reminder.</p>
        </div>
      )}

      {sorted.length > 0 && (
        <div className="divide-y divide-border">
          {sorted.map((r) => {
            const due = dueLabel(r.dueDate);
            const busy = busyId === r.id;
            const hasStreak = !!r.recurrenceDays && (r.currentStreak ?? 0) >= 2;
            const celebrating = celebrateId === r.id;
            const med = r.type === 'medication';
            // A daily dose ticked off today stays ticked until tomorrow.
            const givenToday = med && isSameLocalDay(r.lastCompletedAt);
            return (
              <div key={r.id} className="relative px-4 py-3 flex items-center justify-between gap-3 overflow-hidden">
                {/* Streak celebration — a real, honest count (consecutive
                    on-time completions of THIS recurring reminder, tracked
                    forward from when currentStreak shipped), not a vanity
                    number. Only fires on the completion that reaches 2+. */}
                {celebrating && (
                  <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-1">
                    {['🔥', '🐾', '🔥'].map((emoji, i) => (
                      <span
                        key={i}
                        className="animate-confetti text-2xl"
                        style={{ animationDuration: '1.1s', animationDelay: `${i * 90}ms` }}
                      >
                        {emoji}
                      </span>
                    ))}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-brown truncate">{r.label}</p>
                  <p className={`text-xs ${due.urgent ? 'text-brown font-semibold' : 'text-brown-mid'}`}>
                    {med
                      ? givenToday
                        ? `Given today ✓ · next at ${formatDoseTime(r.dueDate)}`
                        : `${due.text} · ${formatDoseTime(r.dueDate)}`
                      : `${due.text}${r.time ? ` · ${formatPlaydateClock(parsePlaydateTime(r.time) ?? 0)}` : ''}${r.recurrenceDays ? ' · repeats' : ''}`}
                    {hasStreak && (
                      <span className="ml-1.5 font-bold text-amber-600">
                        🔥 {r.currentStreak}{med ? ' days' : ''} in a row
                      </span>
                    )}
                  </p>
                  {r.location && <p className="text-xs text-brown-mid truncate">{r.location}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {APPOINTMENT_REMINDER_TYPES.includes(r.type) && (
                    <button
                      type="button"
                      onClick={() => handleAddToCalendar(r)}
                      aria-label={`Add ${r.label} to calendar`}
                      className="flex h-10 w-10 items-center justify-center text-brown-mid hover:text-brown transition-colors"
                    >
                      📅
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleComplete(r)}
                    disabled={busy || givenToday}
                    aria-label={med ? `Mark ${r.label} as given` : `Mark ${r.label} as done`}
                    className="min-h-[40px] rounded-full bg-cream border-2 border-brown px-3 py-1.5 text-xs font-bold text-brown disabled:opacity-50"
                  >
                    {med ? 'Given' : 'Done'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(r)}
                    disabled={busy}
                    aria-label="Delete reminder"
                    className="flex h-10 w-10 items-center justify-center text-xl text-brown-mid hover:text-brown transition-colors disabled:opacity-50"
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {removedOne && onPassedAway && (
        <button type="button" onClick={onPassedAway} className="min-h-[44px] w-full border-t border-border px-4 text-left text-[13px] font-semibold text-brown-mid underline underline-offset-2">
          Stopping these because {dogName} passed away?
        </button>
      )}
      {!showAdd && quickAdd.length > 0 && (
        <div className="border-t border-border px-4 py-3">
          <p className="mb-1.5 text-xs font-bold text-brown-mid">Quick add</p>
          <div className="flex flex-wrap gap-1.5">
            {quickAdd.map((p) => (
              <button
                key={p.type}
                type="button"
                onClick={() => startQuickAdd(p.type)}
                className="min-h-[36px] rounded-full border-2 border-dashed border-brown bg-cream px-3 text-xs font-bold text-brown"
              >
                + {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
