'use client';
import { useState } from 'react';
import { formatUsDate, reminderDueLabel } from '../../shared/dates';
import { getVaccinationStatus } from '../../shared/profile';
import { CARE_NOTE_FIELDS, type CareNotes } from '../../shared/careNotes';
import { useCareNotes } from '../lib/careNotes';
// web/components/HandoffCard.tsx
// The Handoff Card — one image the owner hands to a sitter, walker, groomer,
// or the friend watching the dog this weekend.
//
// Why this exists: notGoodWith and behaviorFlags are collected on both
// platforms and were rendered on ZERO surfaces. DogProfileForm promises the
// owner, verbatim, "Only what you tell us here can warn another owner before
// a meetup" — this card is the first place that promise pays off, and it
// needs no match, no second user, and no swipe to be worth having.
//
// Every line is something the owner typed. Nothing on this card is verified,
// scored, or inferred — there is deliberately no badge, no percentage, and no
// green checkmark anywhere on it, because a stranger reading it has to be
// able to tell "the owner said so" from "GoDoggyDate checked". So it says
// which one it is, on the vaccination line and again at the bottom.

import type { SavedDogProfile } from '../lib/auth';
import { getHeroPhoto, resolveHeroIndex, getHeroFocus } from '../lib/photos';
import type { Reminder } from '../../shared/types';
import ShareLogo from './ShareLogo';
import { Icon } from './icons';

interface Props {
  profile: SavedDogProfile;
  /** This dog's Cadence reminders. Only overdue and near-term ones are
   *  printed — a sheet for a weekend shouldn't list next year's rabies
   *  booster as if the sitter were supposed to act on it. */
  reminders?: Reminder[];
  /** Forwarded ref target for html2canvas capture — must wrap the whole card. */
  innerRef?: React.Ref<HTMLDivElement>;
}

const SIZE_LABELS: Record<string, string> = {
  S: 'Small',
  M: 'Medium',
  L: 'Large',
  XL: 'Extra large',
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** Anything further out than this isn't a handoff concern. */
const UPCOMING_WINDOW_DAYS = 60;

// Keeps this card's "<date> · <relative>" shape while taking the relative
// half from shared/dates.ts, so the wording matches the other reminder
// surfaces and the absolute half is US-formatted with a year.
function dueText(dueDate: number): { text: string; urgent: boolean } {
  const { days, urgent } = reminderDueLabel(dueDate);
  const date = formatUsDate(new Date(dueDate));
  if (days < 0) {
    const n = Math.abs(days);
    return { text: `${date} · ${n} day${n === 1 ? '' : 's'} overdue`, urgent: true };
  }
  if (days === 0) return { text: `${date} · today`, urgent: true };
  if (days === 1) return { text: `${date} · tomorrow`, urgent: true };
  return { text: date, urgent };
}

function capitalize(value?: string): string | undefined {
  if (!value) return undefined;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-border px-5 py-4">
      <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-brown-light">{title}</p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

/** Owner-declared tags, rendered VERBATIM — never reworded, grouped, or
 *  softened. The owner picked these exact strings and someone's dog meets
 *  this one on the strength of them. */
function TagList({ tags }: { tags: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <span
          key={tag}
          className="rounded-full border-2 border-brown bg-paper px-2.5 py-1 text-[14px] font-bold text-brown"
        >
          {tag}
        </span>
      ))}
    </div>
  );
}

function CareNotesForm({ notes, save, onClose }: {
  notes: CareNotes;
  save: (next: CareNotes) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<CareNotes>(notes);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFailed(false);
    try {
      await save(draft);
      onClose();
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 text-left">
      <p className="text-[13px] leading-relaxed text-brown-mid">
        All optional. Only your household can see these in the app, and they print on the card you share.
      </p>
      {CARE_NOTE_FIELDS.map(({ key, label, limit, hint }) => (
        <label key={key} className="flex flex-col gap-1">
          <span className="text-[14px] font-bold text-brown">{label}</span>
          <textarea
            value={draft[key] ?? ''}
            onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
            maxLength={limit}
            rows={3}
            placeholder={hint}
            className="w-full rounded-xl border-2 border-brown bg-paper px-3 py-2 text-[16px] text-brown"
          />
          <span className="self-end text-[12px] text-brown-light">{(draft[key] ?? '').length}/{limit}</span>
        </label>
      ))}
      {failed && (
        <p role="alert" className="text-[14px] font-bold text-red-700">
          Couldn&apos;t save. Check your connection and try again.
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn-primary px-6 py-2.5 text-base disabled:opacity-50">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onClose} className="btn-secondary px-6 py-2.5 text-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function HandoffCard({ profile, reminders = [], innerRef }: Props) {
  const { notes, canEdit, save } = useCareNotes(profile);
  const [editing, setEditing] = useState(false);
  const photo = getHeroPhoto(profile.photos, resolveHeroIndex(profile));
  const notGoodWith = profile.notGoodWith ?? [];
  const behaviorFlags = profile.behaviorFlags ?? [];
  const declaredNothing = notGoodWith.length === 0 && behaviorFlags.length === 0;

  // vaccinated is typed non-optional on SavedDogProfile, but the form's own
  // state DEFAULTS it to true and dog docs written before the field existed
  // carry no value at all. Read it defensively so "not stated" stays a
  // reachable outcome rather than a missing value silently printing as
  // "not vaccinated" on a sheet a stranger will act on.
  const vaccinated = (profile as { vaccinated?: boolean | null }).vaccinated ?? null;
  const rabies = getVaccinationStatus(profile);

  const identity = [
    profile.breed,
    capitalize(profile.age),
    SIZE_LABELS[profile.size],
  ].filter(Boolean).join(' · ');

  const now = Date.now();
  const upcoming = [...reminders]
    .sort((a, b) => a.dueDate - b.dueDate)
    .filter((r) => r.dueDate - now <= UPCOMING_WINDOW_DAYS * DAY_MS)
    .slice(0, 4);

  return (
    // Fluid up to 360px, rather than the fixed 360 DogTradingCard needs for
    // its 9:16 aspect: this card has no fixed aspect, so letting it shrink on
    // a narrow phone avoids the scale-transform-plus-negative-margin dance and
    // still exports cleanly — html2canvas captures the element at whatever
    // width it rendered at, doubled by its own scale: 2. The Edit button and
    // form sit outside innerRef, so they're never in the shared image.
    <div className="flex w-full max-w-[360px] flex-col gap-3">
      <div
        ref={innerRef}
        className="w-full rounded-[1.5rem] overflow-hidden border-2 border-brown bg-paper shadow-[0_10px_0_rgba(42,31,74,0.12)]"
      >
        {/* Identity */}
        <div className="bg-cream-dark border-b-2 border-brown px-5 py-4 flex items-center gap-4">
          <div className="w-16 h-16 rounded-[1.1rem] overflow-hidden border-2 border-brown bg-sky shrink-0 flex items-center justify-center">
            {photo ? (
              // No crossOrigin, matching DogTradingCard: Firebase Storage isn't
              // CORS-configured for this origin, so requesting it as CORS makes
              // the browser refuse the image outright. html2canvas re-fetches it
              // with its own useCORS during capture, independent of this element.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt={profile.name} className="w-full h-full object-cover" style={{ objectPosition: getHeroFocus(profile) }} />
            ) : (
              <Icon name="dog" size={32} className="text-brown" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-rose">
              Care sheet
            </p>
            <p className="font-display text-2xl text-brown leading-tight truncate">{profile.name}</p>
            {identity && <p className="text-[14px] text-brown-light">{identity}</p>}
          </div>
        </div>

        {/* Owner-declared safety. Both lists print verbatim; when the owner
            declared nothing we say exactly that, rather than implying this dog
            is fine with everyone — an empty answer is not a clearance. */}
        {behaviorFlags.includes('escape artist') && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-[14px] font-black leading-snug text-red-700">
            ⚠️ Escape artist: watch doors and gates, and check the leash and collar before every walk.
          </p>
        )}
        <Section title="What the owner flagged">
          {declaredNothing ? (
            <p className="text-[14px] leading-relaxed text-brown-mid">
              The owner didn&apos;t flag anything here. That means nothing was declared — not that
              nothing applies.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {notGoodWith.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[14px] font-semibold text-brown-mid">Not a good match with</p>
                  <TagList tags={notGoodWith} />
                </div>
              )}
              {behaviorFlags.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[14px] font-semibold text-brown-mid">Good to know before meeting</p>
                  <TagList tags={behaviorFlags} />
                </div>
              )}
            </div>
          )}
        </Section>

        {/* Vaccination. Three distinct states, and "true" is NOT a verified
            badge — the form pre-selects Vaccinated, so a true here can mean the
            owner confirmed it or simply never touched the control. The wording
            attributes it to the owner in every case. */}
        <Section title="Vaccination">
          {vaccinated === false ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5">
              <p className="text-[14px] font-bold text-red-700">Owner marked: NOT vaccinated</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-red-700/80">
                Ask before any contact with other dogs.
              </p>
            </div>
          ) : rabies.tone === 'expired' ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5">
              <p className="text-[14px] font-bold text-red-700">{rabies.label}</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-red-700/80">
                Ask for current paperwork before any contact with other dogs.
              </p>
            </div>
          ) : rabies.tone === 'dated' || vaccinated === true ? (
            <div className="rounded-xl border-2 border-brown bg-paper px-3 py-2.5">
              <p className="text-[14px] font-bold text-brown">{rabies.tone === 'dated' ? rabies.label : 'Owner marked: vaccinated'}</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-brown-light">
                Self-reported. No record was checked — ask for paperwork if you need it.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
              <p className="text-[14px] font-bold text-amber-800">Vaccination status not stated</p>
            </div>
          )}
        </Section>

        {/* Cadence — real reminder rows off dogs/{dogId}/reminders. Rendered
            only when something is actually due; never a "0 due" placeholder. */}
        {upcoming.length > 0 && (
          <Section title="Due next">
            <div className="flex flex-col gap-1.5">
              {upcoming.map((r) => {
                const due = dueText(r.dueDate);
                return (
                  <div key={r.id} className="flex items-baseline justify-between gap-3">
                    <span className="text-[14px] font-semibold text-brown truncate">{r.label}</span>
                    <span className={`text-[13px] shrink-0 ${due.urgent ? 'font-bold text-red-600' : 'text-brown-light'}`}>
                      {due.text}
                    </span>
                  </div>
                );
              })}
            </div>
          </Section>
        )}

        {/* The owner's notes; only the filled-in fields print. */}
        {CARE_NOTE_FIELDS.filter(({ key }) => notes[key]).map(({ key, label }) => (
          <Section key={key} title={label}>
            <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-brown">{notes[key]}</p>
          </Section>
        ))}

        {/* The disclaimer is part of the image on purpose — this card gets
            screenshotted and forwarded, and it has to keep saying this after it
            leaves the app. */}
        <div className="border-t-2 border-brown bg-cream-dark px-5 py-3.5">
          <p className="text-[13px] leading-relaxed text-brown-light">
            GoDoggyDate does not verify any of this. Everything above is what {profile.name}&apos;s
            owner wrote about their own dog.
          </p>
          <div className="mt-2 flex items-center justify-between">
            <ShareLogo height={26} />
            <p className="text-[12px] text-brown-light">godoggydate.com</p>
          </div>
        </div>
      </div>
      {editing ? (
        <CareNotesForm notes={notes} save={save} onClose={() => setEditing(false)} />
      ) : canEdit && (
        <button type="button" onClick={() => setEditing(true)} className="btn-secondary self-center px-6 py-2.5 text-sm">
          Edit care notes
        </button>
      )}
    </div>
  );
}
