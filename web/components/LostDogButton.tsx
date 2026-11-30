'use client';
// web/components/LostDogButton.tsx
// The emergency entry, everywhere it's needed: a red "My dog is lost" that goes
// straight to the one-question alert page (/app/lost/now). While the owner's
// alert is open it becomes "Kaju is missing" and opens the alert instead.
// `compact` is the "Lost dog" pill in the Pupfile header. Mirrors mobile/components/LostDogButton.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { onMyActiveAlert, type LostAlert } from '../lib/lostDog';
import { trackEvent } from '../lib/analytics';
import { Icon, SirenIcon } from './icons';

export default function LostDogButton({ uid, dogName, compact, row }: {
  uid: string; dogName: string; compact?: boolean;
  /** A plain row, for the post type chooser. */
  row?: boolean;
}) {
  const [active, setActive] = useState<LostAlert | null>(null);
  useEffect(() => onMyActiveAlert(uid, setActive), [uid]);

  const href = active ? '/app/lost' : '/app/lost/now';
  const track = () => trackEvent('lost_button_click', { where: compact ? 'pupfile' : 'neighbarkhood', active: !!active });

  if (row) {
    return (
      <Link href={href} onClick={track} className="chip min-h-[44px] justify-center gap-2">
        <Icon name="alarm-light" />
        {active ? `${dogName} is missing` : 'My dog is lost'}
      </Link>
    );
  }

  if (compact) {
    return (
      <Link
        href={href}
        onClick={track}
        aria-label={active ? `${dogName} is missing. Open the alert` : 'My dog is lost'}
        className={`flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-b-[3.5px] border-brown pl-2.5 pr-3.5 text-sm font-black ${
          active ? 'bg-gold text-brown' : 'bg-red-600 text-white'
        }`}
      >
        {active ? <span aria-hidden="true" className="h-2 w-2 rounded-full bg-red-600" /> : <SirenIcon size={20} className="mt-px" />}
        {active ? `${dogName} is missing` : 'Lost dog'}
      </Link>
    );
  }

  return (
    <Link href={href} onClick={track} className="flex min-h-[64px] items-center gap-3 rounded-[1.1rem] border-2 border-brown bg-red-600 px-4 py-3 text-white">
      <SirenIcon size={28} />
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[22px] leading-tight">{active ? `${dogName} is missing` : 'My dog is lost'}</span>
        <span className="block text-[13px] font-bold opacity-95">{active ? 'Open your alert: poster and sightings.' : 'One tap alerts your Pack and neighbors.'}</span>
      </span>
      <span aria-hidden="true" className="text-xl">›</span>
    </Link>
  );
}
