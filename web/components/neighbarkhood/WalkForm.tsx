'use client';
// web/components/neighbarkhood/WalkForm.tsx
// Plan a walk: day, start time, place and an optional note, with a preview of
// how it will list. Rules live in shared/cityFeed.ts.
// Mirrors mobile/components/neighbarkhood/WalkForm.tsx.

import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { FormError, FormTitle, INPUT, LABEL, RadioChips } from './formParts';
import { createCityPost } from '../../lib/cityFeed';
import { listMyPlaceTags, type MyPlaceTag } from '../../lib/places';
import { CITY_FEED_LIMITS, localDateOf, walkStartProblem, walkWhen } from '../../../shared/cityFeed';
import type { CityPost } from '../../../shared/cityFeed';
import { packDayStartTimes } from '../../../shared/packDay';

const TIMES = packDayStartTimes();
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Today, Tomorrow, then the next 5 days. */
function walkDays(): Array<{ value: string; label: string }> {
  const now = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
    const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow'
      : `${WEEKDAYS[day.getDay()]} ${day.getMonth() + 1}/${day.getDate()}`;
    return { value: localDateOf(day.getTime()), label };
  });
}

export default function WalkForm({ uid, onPosted, onCancel }: { uid: string; onPosted: () => void; onCancel: () => void }) {
  const [days] = useState(walkDays);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [parks, setParks] = useState<MyPlaceTag[]>([]);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const postingRef = useRef(false); // state alone lets a same-frame double tap through

  useEffect(() => {
    let active = true;
    // The chips are a shortcut; without them the field still works.
    void listMyPlaceTags(uid)
      .then((tags) => { if (active) setParks(tags.filter((t) => t.category === 'park')); })
      .catch((e) => console.warn('Failed to load parks:', e));
    return () => { active = false; };
  }, [uid]);

  // The poster's own zone, as Pack Days are.
  const startsAtMs = date && time ? new Date(`${date}T${time}`).getTime() : null;
  const when = startsAtMs
    ? walkWhen({ startsAtMs, localDate: date, localTime: time } as CityPost, Date.now())
    : '';

  async function submit() {
    if (postingRef.current) return;
    const problem = !startsAtMs ? 'Pick a day and a time.'
      : walkStartProblem(startsAtMs, Date.now())
        ?? (place.trim() ? null : 'Add where, so neighbors know if it’s near them.');
    if (problem || !startsAtMs) { setError(problem); return; }
    postingRef.current = true;
    setPosting(true);
    setError(null);
    const err = await createCityPost({
      template: 'walk_buddy', text: note, place, startsAtMs, localDate: date, localTime: time,
    });
    postingRef.current = false;
    setPosting(false);
    if (err) { setError(err); return; }
    onPosted();
  }

  return (
    <div className="card space-y-3 p-4">
      <FormTitle>Plan a walk</FormTitle>
      <p className={LABEL}>Day</p>
      <RadioChips label="Day" options={days} value={date || null} onChange={setDate} />
      <p className={LABEL}>Time</p>
      <RadioChips label="Time" options={TIMES} value={time || null} onChange={setTime} sideways />
      <p className={LABEL}>Where</p>
      {parks.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Your parks">
          {parks.map((p) => (
            <button
              key={p.placeId} type="button" aria-pressed={place === p.name} onClick={() => setPlace(p.name)}
              className={`chip min-h-[44px] ${place === p.name ? 'chip-active' : ''}`}
            >
              <Icon name="tree" />
              {p.name}
            </button>
          ))}
        </div>
      )}
      <input
        value={place} onChange={(e) => setPlace(e.target.value)} maxLength={CITY_FEED_LIMITS.maxPlaceLength}
        placeholder="Park or meeting spot" aria-label="Where" className={`${INPUT} min-h-[44px]`}
      />
      <label className={LABEL} htmlFor="walk-note">Note (optional)</label>
      <textarea
        id="walk-note" value={note} onChange={(e) => setNote(e.target.value)}
        maxLength={CITY_FEED_LIMITS.maxTextLength} rows={3} className={INPUT}
      />
      <div aria-live="polite">
        {!!when && (
          <div className="rounded-xl border-2 border-brown bg-cream-dark px-3 py-2">
            <p className="break-words text-[16px] font-black text-brown">{place.trim() ? `${when} · ${place.trim()}` : when}</p>
            {!!note.trim() && <p className="break-words text-[15px] font-bold text-brown">{note.trim()}</p>}
          </div>
        )}
      </div>
      <FormError>{error}</FormError>
      <div className="flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={posting} className="btn-primary min-h-[44px] flex-1 px-5 py-2 disabled:opacity-50">
          {posting ? 'Posting…' : 'Post walk'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary min-h-[44px] px-4 py-2 text-[15px]">Cancel</button>
      </div>
    </div>
  );
}
