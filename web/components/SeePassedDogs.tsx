'use client';
// web/components/SeePassedDogs.tsx
// Pupfile settings: bring every passed dog back to Discover.

import { useState } from 'react';
import { seePassedDogsAgain } from '../lib/discover';

export default function SeePassedDogs({ userId }: { userId: string }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  async function run() {
    setBusy(true);
    setNote('');
    try {
      setNote(await seePassedDogsAgain(userId));
    } catch {
      setNote('We couldn’t bring back your passed dogs. Check your connection and try again.');
    }
    setBusy(false);
  }

  return (
    <div className="card rounded-[1.8rem]">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="w-full min-h-[44px] flex items-center justify-between rounded-[1.8rem] px-4 py-3 text-sm text-brown hover:bg-cream transition-colors disabled:opacity-50"
      >
        <span>See passed dogs again</span>
        <span aria-hidden="true">→</span>
      </button>
      <p role="status" className={note ? 'px-4 pb-3 text-xs text-brown-mid' : 'sr-only'}>{note}</p>
    </div>
  );
}
