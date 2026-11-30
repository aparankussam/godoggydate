'use client';
// web/components/neighbarkhood/Composer.tsx
// The Neighbarkhood post form. Posts use fixed templates (no open forum) and
// expire on their own. Without a template it first asks what kind of post this
// is, with the way into the lost-dog flow. Rules live in shared/cityFeed.ts.
// Mirrors mobile/components/neighbarkhood/Composer.tsx.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon, SirenIcon } from '../icons';
import LostDogButton from '../LostDogButton';
import { TEMPLATE_ICONS, TEMPLATE_ORDER } from './templates';
import { createCityPost, loadLostAlerts, type CityLostAlert } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { CITY_FEED_LIMITS, POST_TEMPLATES } from '../../../shared/cityFeed';
import type { PostTemplate, RecommendCategory } from '../../../shared/cityFeed';
import { PLACE_CATEGORIES, PLACE_CATEGORY_KEYS } from '../../../shared/places';
import { PLACE_ICONS } from '../../../shared/placeIcons';

interface Props {
  uid: string;
  city: string;
  dogName: string;
  /** The kind of post; without it the member chooses first. */
  template?: PostTemplate;
  onPosted: () => void;
  onCancel: () => void;
}

const INPUT = 'w-full rounded-xl border-2 border-brown bg-cream px-3 py-2 text-[16px] font-bold text-brown';

export default function Composer({ uid, city, dogName, template: fixed, onPosted, onCancel }: Props) {
  const [chosen, setChosen] = useState<PostTemplate | null>(null);
  const template = fixed ?? chosen;
  const [text, setText] = useState('');
  const [place, setPlace] = useState('');
  const [category, setCategory] = useState<RecommendCategory | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const postingRef = useRef(false); // state alone lets a same-frame double tap through

  // The button that opened each step is gone, so move focus (and the view) here.
  useEffect(() => { heading.current?.focus(); }, [template]);

  // A found dog may already have a family looking: show their alerts first.
  useEffect(() => {
    if (template !== 'found_dog') return undefined;
    let active = true;
    void getBlockedUserIds(uid)
      .then((blocked) => loadLostAlerts(city, blocked))
      .then((alerts) => { if (active) setLost(alerts.filter((a) => a.data.status !== 'found')); });
    return () => { active = false; };
  }, [template, uid, city]);

  async function submit() {
    if (!template || postingRef.current) return;
    postingRef.current = true;
    setPosting(true);
    setPostError(null);
    const err = await createCityPost({ template, text, place, category: category ?? undefined });
    postingRef.current = false;
    setPosting(false);
    if (err) { setPostError(err); return; }
    onPosted();
  }

  const cancel = <button type="button" onClick={onCancel} className="btn-secondary min-h-[44px] px-4 py-2 text-[15px]">Cancel</button>;
  const title = (label: string) => (
    <h2 ref={heading} tabIndex={-1} className="scroll-mt-4 font-display text-[20px] leading-none text-brown outline-none">{label}</h2>
  );

  if (!template) {
    return (
      <div className="card flex flex-col gap-3 p-4">
        {title('What’s your bark about?')}
        {TEMPLATE_ORDER.map((k) => (
          <button key={k} type="button" onClick={() => setChosen(k)} className="chip min-h-[44px] justify-center gap-2">
            <Icon name={TEMPLATE_ICONS[k]} />
            {POST_TEMPLATES[k].label}
          </button>
        ))}
        <LostDogButton uid={uid} dogName={dogName} />
        {cancel}
      </div>
    );
  }

  return (
    <div className="card space-y-3 p-4">
      {title(POST_TEMPLATES[template].label)}
      <p className="text-[15px] font-extrabold text-brown-mid">{POST_TEMPLATES[template].prompt}</p>
      {template === 'found_dog' && lost.length > 0 && (
        <div className="rounded-xl border-2 border-brown bg-cream-dark px-3 py-2">
          <p className="text-[14px] font-black text-brown">Is it one of these lost dogs? Tap one to tell the family:</p>
          {lost.map((a) => (
            <Link key={a.id} href={`/lost/${a.id}`} className="flex min-h-[44px] items-center gap-1.5 text-[15px] font-black text-brown underline">
              <SirenIcon size={16} className="text-red-600" />
              <span className="min-w-0">{String(a.data.dogName ?? 'A dog')}{a.data.lastSeen ? `, last seen ${String(a.data.lastSeen)}` : ''}</span>
            </Link>
          ))}
        </div>
      )}
      {template === 'recommend' && (
        <div className="flex flex-wrap gap-1.5">
          {PLACE_CATEGORY_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={category === k}
              onClick={() => setCategory(category === k ? null : k)}
              className={`chip min-h-[44px] ${category === k ? 'chip-active' : ''}`}
            >
              <Icon name={PLACE_ICONS[k]} />
              {PLACE_CATEGORIES[k].label}
            </button>
          ))}
        </div>
      )}
      <textarea
        value={text} onChange={(e) => setText(e.target.value)} maxLength={CITY_FEED_LIMITS.maxTextLength} rows={3}
        placeholder="Keep it short and friendly" aria-label="Post text" className={INPUT}
      />
      <input
        value={place} onChange={(e) => setPlace(e.target.value)} maxLength={CITY_FEED_LIMITS.maxPlaceLength}
        placeholder={POST_TEMPLATES[template].placeRequired ? 'Where? (required)' : 'Where? (optional)'} aria-label="Place"
        className={`${INPUT} min-h-[44px]`}
      />
      {postError && <p role="alert" className="rounded-xl border-2 border-brown bg-cream px-3 py-2 text-[15px] font-black text-brown">{postError}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={posting || !text.trim()} className="btn-primary min-h-[44px] flex-1 px-5 py-2 disabled:opacity-50">
          {posting ? 'Posting…' : 'Post'}
        </button>
        {cancel}
      </div>
    </div>
  );
}
