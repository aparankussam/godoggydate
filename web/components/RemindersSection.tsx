'use client';
// web/components/RemindersSection.tsx
// Cadence — a calendar for the dog-care dates nobody holds in their head.
// The one feature this week's strategy research identified as genuinely
// recurring (everything else proposed was a one-shot document generator in
// a subscription costume). Free for now — see reminders.ts for the data
// layer and firestore.rules for the owner-only guard.

import { useMemo, useState } from 'react';
import { REMINDER_PRESETS, completeReminder, createReminder, deleteReminder, updateReminder } from '../lib/reminders';
// Wording lives in shared/dates.ts's reminderDueLabel so the same reminder
// can't describe itself two different ways across tabs or platforms.
import { formatDoseTime, isSameLocalDay, reminderDueLabel } from '../../shared/dates';
import {
  businessClockNote,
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
import type { Reminder, ReminderType } from '../../shared/types';
import { APPOINTMENT_REMINDER_TYPES } from '../../shared/types';
import { buildReminderIcs, formatPlaydateClock, parsePlaydateTime, reminderIcsFileName } from '../../shared/playdates';

interface Props {
  dogId: string;
  reminders: Reminder[];
  dogName?: string;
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

const INPUT = 'min-h-[40px] rounded-xl border-2 border-brown bg-cream px-3 py-2 text-sm text-brown';

// Moves keyboard and screen-reader focus to the form, which also scrolls it into view from a row far below.
const focusOnOpen = (el: HTMLElement | null) => el?.focus();

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-[36px] rounded-full border-2 border-brown px-3 text-xs font-bold ${on ? 'bg-brown text-cream' : 'bg-cream text-brown'}`}
    >
      {children}
    </button>
  );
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

export default function RemindersSection({ dogId, reminders, dogName }: Props) {
  // One form for add and edit. `initial` is the draft as opened; editingId is null for a new reminder.
  const [form, setForm] = useState<{ draft: ReminderDraft; initial: ReminderDraft; editingId: string | null } | null>(null);
  const [customRepeat, setCustomRepeat] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [celebrateId, setCelebrateId] = useState<string | null>(null);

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
  // One-tap starters for the usual ones, so people see what a reminder can be. Hidden once the dog has one.
  const quickAdd = useMemo(
    () => QUICK_ADD_TYPES.filter((t) => !reminders.some((r) => r.type === t)).map((t) => REMINDER_PRESETS.find((p) => p.type === t)!).filter(Boolean),
    [reminders],
  );

  function openForm(next: ReminderDraft, editingId: string | null) {
    setForm({ draft: next, initial: next, editingId });
    setCustomRepeat(false);
    setError(null);
  }

  function change(patch: Partial<ReminderDraft>) {
    setForm((f) => f && { ...f, draft: { ...f.draft, ...patch } });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!open) return;
    const problem = draftProblem(open.draft, editing ? open.initial : null);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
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
        setTimeout(() => setCelebrateId(null), 1400);
      }
    } catch {
      // Non-critical — the reminder just stays as-is, user can retry.
    } finally {
      setBusyId(null);
    }
  }

  function handleAddToCalendar(reminder: Reminder) {
    const ics = buildReminderIcs({ ...reminder, time: reminderClock(reminder) }, { dogName: dogName ?? '' });
    downloadTextFile(reminderIcsFileName(reminder.label), 'text/calendar;charset=utf-8', ics);
  }

  async function handleDelete(reminder: Reminder) {
    setBusyId(reminder.id);
    try {
      await deleteReminder(dogId, reminder.id);
    } catch {
      setBusyId(null);
    }
  }

  return (
    <div className="card rounded-[1.8rem] overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex items-center justify-between">
        <div>
          <p className="text-sm font-bold text-brown">Reminders</p>
          <p className="text-xs text-brown-mid">Sorted by what needs you first.</p>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => openForm(newDraft(REMINDER_PRESETS[0]), null)}
            className="-my-3 -mr-2 px-2 py-3 text-xs font-bold text-brown hover:text-brown/80 transition-colors"
          >
            + Add reminder
          </button>
        )}
      </div>

      {open && draft && (
        <form
          key={open.editingId ?? 'new'}
          onSubmit={handleSave}
          noValidate
          className="px-4 py-3 border-b border-border bg-cream-dark/40 flex flex-col gap-2.5"
        >
          <h3 ref={focusOnOpen} tabIndex={-1} className="text-sm font-bold text-brown outline-none">
            {open.editingId ? 'Edit reminder' : `New reminder for ${dogName || 'your dog'}`}
          </h3>
          <p className="text-xs font-bold text-brown-mid">What is it?</p>
          {/* Chips, as in the app: every kind of reminder visible at once. */}
          <div role="group" aria-label="What is it?" className="flex flex-wrap gap-1.5">
            {REMINDER_PRESETS.map((p) => (
              <Chip
                key={p.type}
                on={draft.type === p.type}
                onClick={() => {
                  // Tapping the chosen one again must not wipe a typed name.
                  if (p.type === draft.type) return;
                  change(withPreset(draft, p));
                  setCustomRepeat(false);
                }}
              >
                {p.label}
              </Chip>
            ))}
          </div>
          {hint && <p className="text-xs text-brown-mid">{hint}</p>}
          <label className="flex flex-col gap-1 text-xs font-bold text-brown-mid">
            {isMed ? 'Medicine name' : 'Name'}
            <input
              type="text"
              value={draft.label}
              onChange={(e) => change({ label: e.target.value })}
              placeholder={isMed ? 'e.g. Apoquel, 1 tablet' : 'e.g. Refill anxiety meds'}
              maxLength={isMed ? 60 : 80}
              className={INPUT}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold text-brown-mid">
            Date
            <input type="date" value={draft.date} onChange={(e) => change({ date: e.target.value })} className={INPUT} />
          </label>
          <div role="group" aria-label="Date shortcuts" className="flex flex-wrap gap-1.5">
            {SHORTCUTS.map((s) => (
              <Chip key={s.id} on={draft.date === shortcutDate(s.id)} onClick={() => change({ date: shortcutDate(s.id) })}>
                {s.label}
              </Chip>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-xs font-bold text-brown-mid">
            Time
            <input type="time" value={draft.time} onChange={(e) => change({ time: e.target.value })} className={INPUT} />
          </label>
          {!isMed && (
            <>
              <p className="text-xs font-bold text-brown-mid">Repeat</p>
              <div role="group" aria-label="Repeat" className="flex flex-wrap gap-1.5">
                {REPEATS.map((o) => (
                  <Chip
                    key={o.label}
                    on={!showCustom && sameRepeat(o.repeat, draft.repeat)}
                    onClick={() => {
                      change({ repeat: o.repeat });
                      setCustomRepeat(false);
                    }}
                  >
                    {o.label}
                  </Chip>
                ))}
                <Chip
                  on={showCustom}
                  onClick={() => {
                    change({ repeat: draft.repeat ?? { every: 1, unit: 'day' } });
                    setCustomRepeat(true);
                  }}
                >
                  Custom
                </Chip>
              </div>
              {showCustom && draft.repeat && (
                <div className="flex items-center gap-2 text-xs font-bold text-brown-mid">
                  Every
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={365}
                    aria-label="Repeat every"
                    value={draft.repeat.every || ''}
                    onChange={(e) => {
                      change({ repeat: { ...draft.repeat!, every: Number(e.target.value) } });
                      setCustomRepeat(true);
                    }}
                    className={`${INPUT} w-20`}
                  />
                  <select
                    aria-label="Repeat unit"
                    value={draft.repeat.unit}
                    onChange={(e) => {
                      change({ repeat: { ...draft.repeat!, unit: e.target.value as RepeatUnit } });
                      setCustomRepeat(true);
                    }}
                    className={INPUT}
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>{u}s</option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}
          {APPOINTMENT_REMINDER_TYPES.includes(draft.type) && (
            <label className="flex flex-col gap-1 text-xs font-bold text-brown-mid">
              Location
              <input
                type="text"
                value={draft.location}
                onChange={(e) => change({ location: e.target.value })}
                placeholder="Where (optional)"
                maxLength={120}
                className={INPUT}
              />
            </label>
          )}
          {summary && <p aria-live="polite" className="text-xs font-semibold text-brown">{summary}</p>}
          {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="btn-secondary flex-1 py-2 text-sm disabled:opacity-50">
              {saving ? 'Saving…' : 'Save reminder'}
            </button>
            <button type="button" onClick={() => setForm(null)} className="min-h-[40px] px-3 text-sm font-bold text-brown">
              Cancel
            </button>
          </div>
        </form>
      )}

      {reminders.length === 0 && !open && (
        <div className="px-4 pt-5 pb-2 text-center">
          <p className="text-sm text-brown-mid">Nothing due yet. Add your first reminder.</p>
        </div>
      )}

      {groups.map((group) => (
        <div key={group.title} className="border-b border-border last:border-b-0">
          <h3 className="px-4 pt-3 text-xs font-bold uppercase tracking-wide text-brown-mid">{group.title}</h3>
          <div className="divide-y divide-border">
          {group.items.map((r) => {
            const due = reminderDueLabel(r.dueDate);
            const clock = parsePlaydateTime(reminderClock(r));
            const busy = busyId === r.id;
            const hasStreak = !!r.recurrenceDays && (r.currentStreak ?? 0) >= 2;
            const celebrating = celebrateId === r.id;
            const med = r.type === 'medication';
            // A daily dose ticked off today stays ticked until tomorrow.
            const givenToday = med && isSameLocalDay(r.lastCompletedAt);
            return (
              <div key={r.id} className="relative px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 overflow-hidden">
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
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-sm font-semibold text-brown truncate">{r.label}</p>
                  <p className={`text-xs ${due.urgent ? 'text-brown font-semibold' : 'text-brown-mid'}`}>
                    {givenToday
                      ? `Given today ✓ · next at ${formatDoseTime(r.dueDate)}`
                      : [due.text, clock === null ? '' : formatPlaydateClock(clock), businessClockNote(r), repeatLabel(r)].filter(Boolean).join(' · ')}
                    {hasStreak && (
                      <span className="ml-1.5 font-bold text-amber-600">
                        🔥 {r.currentStreak}{med ? ' days' : ''} in a row
                      </span>
                    )}
                  </p>
                  {r.location && <p className="text-xs text-brown-mid truncate">{r.location}</p>}
                </div>
                <div className="ml-auto flex items-center gap-2 shrink-0">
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
                    onClick={() => openForm(draftFromReminder(r), r.id)}
                    disabled={busy || saving}
                    aria-label={`Edit ${r.label}`}
                    className="min-h-[40px] px-1.5 text-xs font-bold text-brown underline underline-offset-2 disabled:opacity-50"
                  >
                    Edit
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
        </div>
      ))}
      {!open && quickAdd.length > 0 && (
        <div className="px-4 py-3">
          <p className="mb-1.5 text-xs font-bold text-brown-mid">Quick add</p>
          <div className="flex flex-wrap gap-1.5">
            {quickAdd.map((p) => (
              <button
                key={p.type}
                type="button"
                onClick={() => openForm(newDraft(p), null)}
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
