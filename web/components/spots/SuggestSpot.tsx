'use client';
// web/components/spots/SuggestSpot.tsx
// "Suggest a vet": type a name, pick an Apple Maps listing. A business already
// there opens the vote pop-up instead. Free text can't be saved.
// Mirrors mobile/components/spots/SuggestSpot.tsx.

import { useState } from 'react';
import { FormError } from '../neighbarkhood/formParts';
import PlaceSearch from '../business/PlaceSearch';
import VoteSheet from './VoteSheet';
import { suggestSpot, type SpotPick } from '../../lib/spots';
import { placeErrorMessage } from '../../lib/places';
import { duplicateLine } from '../../../shared/spots';
import { PLACE_CATEGORIES, SITTER_NAME_HINT, type PlaceCategory } from '../../../shared/places';

export default function SuggestSpot({ uid, category, near }: { uid: string; category: PlaceCategory; near?: { lat: number; lng: number } }) {
  const noun = PLACE_CATEGORIES[category].noun;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vote, setVote] = useState<{ spotId: string; exists: boolean } | null>(null);

  async function suggest(pick: SpotPick): Promise<boolean> {
    setError(null);
    try {
      setVote(await suggestSpot(category, pick));
      setOpen(false);
      return true;
    } catch (failure) {
      setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.'));
      return false;
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" aria-expanded={open} onClick={() => { setOpen((o) => !o); setError(null); }} className="btn-primary min-h-[48px] w-full">Suggest a {noun}</button>
      {open && (
        <div className="card space-y-2 p-4">
          {category === 'sitter' && <p className="text-[14px] font-extrabold text-brown-mid">{SITTER_NAME_HINT}</p>}
          <PlaceSearch near={near} onPick={suggest} placeholder={`Search for a ${noun}`} />
          <FormError>{error}</FormError>
        </div>
      )}
      {vote && (
        <VoteSheet uid={uid} spotId={vote.spotId} title={vote.exists ? duplicateLine(category) : 'Added. Wag or growl?'} onClose={() => setVote(null)} />
      )}
    </div>
  );
}
