'use client';
// web/components/neighbarkhood/SpotAskForm.tsx
// Ask neighbors for a Sniff Spot: a category and an optional detail. It has a
// lighter gate than other posts (askPlaceRec), so the server's answer is shown as is.
// Mirrors mobile/components/neighbarkhood/SpotAskForm.tsx.

import { useRef, useState } from 'react';
import { Icon } from '../icons';
import { FormError, FormTitle, INPUT, LABEL, RadioChips } from './formParts';
import { askPlaceRec, placeErrorMessage } from '../../lib/places';
import { PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, type PlaceCategory } from '../../../shared/places';
import { PLACE_ICONS } from '../../../shared/placeIcons';

const DETAIL_MAX = 200;

const OPTIONS = PLACE_CATEGORY_KEYS.map((k) => ({
  value: k, label: PLACE_CATEGORIES[k].label, icon: <Icon name={PLACE_ICONS[k]} />,
}));

export default function SpotAskForm({ onAsked, onCancel }: { onAsked: () => void; onCancel: () => void }) {
  const [category, setCategory] = useState<PlaceCategory | null>(null);
  const [detail, setDetail] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const askingRef = useRef(false); // state alone lets a same-frame double tap through

  async function ask() {
    if (askingRef.current) return;
    if (!category) { setError('Pick a category.'); return; }
    askingRef.current = true;
    setAsking(true);
    setError(null);
    try {
      await askPlaceRec(category, detail);
    } catch (err) {
      setError(placeErrorMessage(err, 'We couldn’t send that. Please try again.'));
      askingRef.current = false;
      setAsking(false);
      return;
    }
    askingRef.current = false;
    setAsking(false);
    onAsked();
  }

  return (
    <div className="card space-y-3 p-4">
      <FormTitle>Ask neighbors for a spot</FormTitle>
      <RadioChips<PlaceCategory> label="Category" options={OPTIONS} value={category} onChange={setCategory} />
      <label className={LABEL} htmlFor="spot-detail">Anything to add? (optional)</label>
      <textarea id="spot-detail" value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={DETAIL_MAX} rows={3} className={INPUT} />
      <p className="text-[15px] font-extrabold text-brown-mid">Neighbors who use one get a nudge. You won’t see who.</p>
      <FormError>{error}</FormError>
      <div className="flex gap-2">
        <button type="button" onClick={() => void ask()} disabled={asking} className="btn-primary min-h-[44px] flex-1 px-5 py-2 disabled:opacity-50">
          {asking ? 'Asking…' : 'Ask'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary min-h-[44px] px-4 py-2 text-[15px]">Cancel</button>
      </div>
    </div>
  );
}
