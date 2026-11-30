'use client';
// web/components/neighbarkhood/Composer.tsx
// The Neighbarkhood post form. Posts use fixed templates (no open forum) and
// expire on their own. Without a template it first asks what kind of post this
// is, with the way into the lost-dog flow. Walkies and Sniff Spots have their own
// forms (WalkForm, SpotAskForm). Rules live in shared/cityFeed.ts.
// Mirrors mobile/components/neighbarkhood/Composer.tsx.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon, SirenIcon } from '../icons';
import LostDogButton from '../LostDogButton';
import WalkForm from './WalkForm';
import SpotAskForm from './SpotAskForm';
import { FormError, FormTitle, INPUT, RadioChips } from './formParts';
import { TEMPLATE_ICONS, TEMPLATE_ORDER } from './templates';
import { createCityPost, loadLostAlerts, uploadPostPhoto, type CityLostAlert } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import {
  CITY_FEED_LIMITS, PHOTO_TEMPLATES, POST_TEMPLATES, SITTER_SWAP_LABELS, validatePostFields,
} from '../../../shared/cityFeed';
import type { PostTemplate, SitterSwap } from '../../../shared/cityFeed';

const SWAPS = (['need', 'offer'] as const).map((value) => ({ value, label: SITTER_SWAP_LABELS[value] }));

interface Props {
  uid: string;
  city: string;
  dogName: string;
  /** The kind of post; without it the member chooses first. */
  template?: PostTemplate;
  onPosted: () => void;
  onCancel: () => void;
}

export default function Composer({ uid, city, dogName, template: fixed, onPosted, onCancel }: Props) {
  const [chosen, setChosen] = useState<PostTemplate | null>(null);
  const template = fixed ?? chosen;
  const [text, setText] = useState('');
  const [place, setPlace] = useState('');
  const [swap, setSwap] = useState<SitterSwap | null>(null);
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null); // uploaded on Post
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const postingRef = useRef(false); // state alone lets a same-frame double tap through

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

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
    if (template === 'sitter_swap' && !swap) { setPostError('Choose Need a sitter or Can help.'); return; }
    const input = { template, text, place, ...(swap ? { swap } : {}) };
    // Checked before the upload, so a missing field doesn't leave a photo behind.
    const fields = validatePostFields(input);
    if ('message' in fields) { setPostError(fields.message); return; }
    postingRef.current = true;
    setPosting(true);
    setPostError(null);
    let photoUrl: string | undefined;
    if (photo) {
      try {
        photoUrl = await uploadPostPhoto(uid, photo.file);
      } catch (error) {
        console.warn('Failed to upload the photo:', error);
        const message = error instanceof Error ? error.message : '';
        setPostError(message.startsWith('This photo format')
          ? message
          : 'The photo didn’t upload. Try again or post without it.');
        postingRef.current = false;
        setPosting(false);
        return;
      }
    }
    const err = await createCityPost({ ...input, photoUrl });
    postingRef.current = false;
    setPosting(false);
    if (err) { setPostError(err); return; }
    onPosted();
  }

  const cancel = <button type="button" onClick={onCancel} className="btn-secondary min-h-[44px] px-4 py-2 text-[15px]">Cancel</button>;

  if (!template) {
    return (
      <div className="card flex flex-col gap-3 p-4">
        <FormTitle>What’s your bark about?</FormTitle>
        {TEMPLATE_ORDER.map((k) => (
          <button key={k} type="button" onClick={() => setChosen(k)} className="chip min-h-[44px] justify-center gap-2">
            <Icon name={TEMPLATE_ICONS[k]} />
            {POST_TEMPLATES[k].label}
          </button>
        ))}
        <div className="flex flex-col border-t-2 border-brown pt-3">
          <LostDogButton uid={uid} dogName={dogName} row />
        </div>
        {cancel}
      </div>
    );
  }

  if (template === 'walk_buddy') return <WalkForm uid={uid} onPosted={onPosted} onCancel={onCancel} />;
  if (template === 'recommend') return <SpotAskForm onAsked={onPosted} onCancel={onCancel} />;

  return (
    <div className="card space-y-3 p-4">
      <FormTitle>{POST_TEMPLATES[template].label}</FormTitle>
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
      {template === 'sitter_swap' && <RadioChips<SitterSwap> label="Need or offer" options={SWAPS} value={swap} onChange={setSwap} />}
      <textarea
        value={text} onChange={(e) => setText(e.target.value)} maxLength={CITY_FEED_LIMITS.maxTextLength} rows={3}
        placeholder="Keep it short and friendly" aria-label="Post text" className={INPUT}
      />
      <input
        value={place} onChange={(e) => setPlace(e.target.value)} maxLength={CITY_FEED_LIMITS.maxPlaceLength}
        placeholder={POST_TEMPLATES[template].placeRequired ? 'Where? (required)' : 'Where? (optional)'} aria-label="Place"
        className={`${INPUT} min-h-[44px]`}
      />
      {PHOTO_TEMPLATES.includes(template) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo.url} alt="Your photo" className="h-[72px] w-[72px] rounded-xl border-2 border-brown object-cover" />
          )}
          <input
            ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ''; // the same file can be picked again
              if (file) { setPhoto({ file, url: URL.createObjectURL(file) }); setPostError(null); }
            }}
          />
          {/* One button for both, so keyboard focus stays put. */}
          <button
            type="button" disabled={posting} className="chip min-h-[44px] px-4 disabled:opacity-50"
            onClick={() => (photo ? setPhoto(null) : fileInput.current?.click())}
          >
            {!photo && <Icon name="camera-outline" />}
            {photo ? 'Remove photo' : 'Add a photo'}
          </button>
        </div>
      )}
      <FormError>{postError}</FormError>
      <div className="flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={posting || !text.trim()} className="btn-primary min-h-[44px] flex-1 px-5 py-2 disabled:opacity-50">
          {posting ? 'Posting…' : 'Post'}
        </button>
        {cancel}
      </div>
    </div>
  );
}
