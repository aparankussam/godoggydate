'use client';
// web/components/spots/VoteSheet.tsx
// Two big buttons, Wag or Growl, with a howl: a first vote, or an edit to yours. Also the
// "already suggested" pop-up, which is this with another title.
// Mirrors mobile/components/spots/VoteSheet.tsx.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import ConfirmDialog from '../neighbarkhood/ConfirmDialog';
import { FormError, INPUT, LABEL } from '../neighbarkhood/formParts';
import { Icon } from '../icons';
import SpotMap from './SpotMap';
import { useMyVote, useSpotDetails, useWatch } from './hooks';
import { deleteSpotVote, editSpotVote, voteSpot, watchSpot } from '../../lib/spots';
import { placeErrorMessage } from '../../lib/places';
import { HOWL_MAX, HOWL_PROMPT, validateHowl, type Spot, type Vote } from '../../../shared/spots';
import { sendVoteLabel } from '../../../shared/spotCards';
import { TAG_COLORS } from '../../../shared/postCards';

const VOTES = [
  { value: 'wag', label: 'Wag', icon: 'paw', color: TAG_COLORS.green },
  { value: 'growl', label: 'Growl', icon: 'emoticon-angry-outline', color: TAG_COLORS.red },
] as const;

/** A modal form over the page. Escape closes it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => { dialog?.close(); previous?.focus(); };
  }, []);
  return (
    <dialog
      ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="card !m-auto max-h-[92dvh] w-[calc(100%-2rem)] max-w-md space-y-3 overflow-y-auto p-5 text-brown backdrop:bg-black/40"
    >
      <h2 id={id} className="font-display text-[20px] leading-tight">{title}</h2>
      {children}
    </dialog>
  );
}

export default function VoteSheet({ uid, spotId, initial, title, onClose }: {
  uid: string; spotId: string;
  /** The button that was tapped. */
  initial?: Vote;
  title?: string;
  onClose: () => void;
}) {
  const mine = useMyVote(uid, spotId);
  const spot = useWatch<Spot | null>(spotId, (next, fail) => watchSpot(spotId, next, fail)).value;
  const { found, error: lookupError, retry } = useSpotDetails(spot ? [spot] : []);
  const info = found.get(spotId);
  const [picked, setPicked] = useState<Vote | null>(initial ?? null);
  const vote = picked ?? mine?.vote ?? null;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const busyRef = useRef(false); // state alone lets a same-frame double tap through

  async function run(save: () => Promise<unknown>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await save();
      onClose();
    } catch (failure) {
      setError(placeErrorMessage(failure, 'That didn’t go through. Please try again.'));
      busyRef.current = false;
      setBusy(false);
    }
  }

  function submit() {
    if (!vote) return;
    const checked = validateHowl(text, HOWL_MAX);
    if ('message' in checked) { setError(checked.message); return; }
    if (mine && !checked.value && vote === mine.vote) { setError('Change your vote or add a comment.'); return; }
    void run(() => (mine ? editSpotVote(spotId, vote, checked.value) : voteSpot(spotId, vote, checked.value)));
  }

  return (
    <Sheet title={title ?? (mine ? 'Edit your vote' : 'Cast your vote')} onClose={onClose}>
      {info ? (
        <>
          <p className="break-words text-[16px] font-black">{info.name}<span className="block text-[13px] font-bold text-brown-mid">{info.address}</span></p>
          <SpotMap points={[{ lat: info.lat, lng: info.lng, title: info.name }]} />
        </>
      ) : (
        <div className="space-y-2">
          <p role="status" className="text-[14px] font-extrabold text-brown-mid">
            {lookupError || info === null ? 'Business details unavailable.' : 'Loading the business…'}
          </p>
          {!!lookupError && <button type="button" className="chip min-h-[44px] px-4" onClick={retry}>Try again</button>}
        </div>
      )}
      {mine === undefined ? <p role="status" className="text-[14px] font-extrabold text-brown-mid">Loading…</p> : (
        <>
          <div role="group" aria-label="Your vote" className="grid grid-cols-2 gap-3">
            {VOTES.map((o) => {
              const on = vote === o.value;
              return (
                <button
                  key={o.value} type="button" aria-pressed={on} onClick={() => setPicked(o.value)}
                  className="flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-2xl border-[3px] text-[18px] font-black"
                  style={{ borderColor: o.color.text, backgroundColor: on ? o.color.text : o.color.bg, color: on ? '#fff' : o.color.text }}
                >
                  <Icon name={o.icon} size={32} />
                  {o.label}
                </button>
              );
            })}
          </div>
          <label className={LABEL} htmlFor="spot-howl">{HOWL_PROMPT}</label>
          <textarea id="spot-howl" value={text} onChange={(e) => setText(e.target.value)} maxLength={HOWL_MAX} rows={3} className={INPUT} />
          <p className="text-[13px] font-bold text-brown-mid">
            {mine
              ? (mine.howl ? 'Your first howl stays as written; this is added under it as an edit.' : 'A comment is optional.')
              : 'Votes and howls are public to signed-in members, with your dog’s name and photo.'}
          </p>
        </>
      )}
      <FormError>{error}</FormError>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={submit} disabled={busy || !vote || mine === undefined} className="btn-primary min-h-[44px] flex-1 px-5 py-2 disabled:opacity-50">
          {busy ? 'Sending…' : sendVoteLabel(vote)}
        </button>
        <button type="button" onClick={onClose} className="btn-secondary min-h-[44px] px-4 py-2 text-[15px]">Not now</button>
      </div>
      {mine && (
        <button type="button" disabled={busy} onClick={() => setConfirming(true)} className="min-h-[44px] text-[14px] font-black text-red-600 underline">Delete my vote</button>
      )}
      {confirming && (
        <ConfirmDialog
          title="Delete your vote?" body="Your howl, its edits and its replies go with it." confirm="Delete" destructive
          onClose={() => setConfirming(false)} onConfirm={() => void run(() => deleteSpotVote(spotId))}
        />
      )}
    </Sheet>
  );
}
