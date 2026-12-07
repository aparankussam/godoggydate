'use client';
// web/components/LostDogButton.tsx
// The emergency entry, everywhere it's needed: a slim red "Report my dog lost" bar
// that goes straight to the one-question alert page (/app/lost/now). While the
// owner's alert is open it becomes "Kaju is missing" and opens the alert instead.
// `compact` is the "Lost dog" pill in the Pupfile header. Mirrors mobile/components/LostDogButton.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { onMyActiveAlert, type LostAlert } from '../lib/lostDog';
import { trackEvent } from '../lib/analytics';
import { Icon, SirenIcon } from './icons';

export default function LostDogButton({ uid, dogName, compact, round }: {
  uid: string; dogName: string; compact?: boolean;
  /** The compact button as a circle with only the siren. */
  round?: boolean;
}) {
  const [active, setActive] = useState<LostAlert | null>(null);
  useEffect(() => onMyActiveAlert(uid, setActive), [uid]);

  const href = active ? '/app/lost' : '/app/lost/now';
  const track = () => trackEvent('lost_button_click', { where: compact && !round ? 'pupfile' : 'neighbarkhood', active: !!active });

  if (compact) {
    return (
      <Link
        href={href}
        onClick={track}
        data-tour-target={round ? undefined : 'pupfile-siren'}
        aria-label={active ? `${dogName} is missing. Open the alert` : 'Report my dog lost'}
        className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-b-[3.5px] border-brown text-sm font-black ${
          round ? 'h-11 w-11 flex-none justify-center' : 'h-10 pl-2.5 pr-3.5'
        } ${active ? 'bg-gold text-brown' : 'bg-red-600 text-white'}`}
      >
        {active && !round ? <span aria-hidden="true" className="h-2 w-2 rounded-full bg-red-600" /> : <SirenIcon size={20} className="mt-px" />}
        {!round && (active ? `${dogName} is missing` : 'Lost dog')}
      </Link>
    );
  }

  return (
    <Link href={href} onClick={track} className="flex min-h-[44px] items-center gap-2.5 rounded-xl border-2 border-brown bg-red-600 px-3 py-2 text-white">
      <SirenIcon size={20} />
      <span className="min-w-0 flex-1 break-words text-[15px] font-black">{active ? `${dogName} is missing` : 'Report my dog lost'}</span>
      <Icon name="chevron-right" size={20} />
    </Link>
  );
}
