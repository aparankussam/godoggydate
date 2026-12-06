'use client';
// web/components/AppTour.tsx
// The first-run tour: a card above the tab bar (beside the rail on desktop)
// that walks the five tabs, really switching to each one. Tapping anywhere
// that leaves the step's page ends it. Mounted by AppLayoutShell.

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';
import { markTourSeen, TOUR_HREF, TOUR_STEPS, tourWelcome } from '../lib/tour';

interface Props {
  uid: string;
  dogName: string | undefined;
  onDone: () => void;
}

const hrefFor = (index: number) => (index === 0 ? '/app' : TOUR_HREF[TOUR_STEPS[index - 1].tab]);

export default function AppTour({ uid, dogName, onDone }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState(0);
  const [foundingNumber, setFoundingNumber] = useState<number | null>(null);
  const expectedPath = useRef('/app');
  const titleRef = useRef<HTMLHeadingElement>(null);

  // The number is given by a Cloud Function a moment after the first save.
  useEffect(() => {
    const { db } = getFirebase();
    return onSnapshot(
      doc(db, 'dogs', uid),
      (snap) => {
        const n = snap.data()?.foundingPackNumber;
        setFoundingNumber(typeof n === 'number' ? n : null);
      },
      () => { /* offline: the welcome just skips the number */ },
    );
  }, [uid]);

  function finish(goHome: boolean) {
    markTourSeen(uid);
    if (goHome && pathname !== '/app') router.push('/app');
    onDone();
  }

  function go(next: number) {
    // A step change is still loading: a second tap now would end the tour
    // when that page lands.
    if (pathname !== expectedPath.current) return;
    const href = hrefFor(next);
    expectedPath.current = href;
    setIndex(next);
    if (pathname !== href) router.push(href);
  }

  // They tapped a tab or a link: the tour is over, and stays over.
  useEffect(() => {
    if (pathname !== expectedPath.current) finish(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a path change ends it
  }, [pathname]);

  useEffect(() => {
    titleRef.current?.focus();
  }, [index]);

  const isWelcome = index === 0;
  const isLast = index === TOUR_STEPS.length;
  const { title, body } = isWelcome ? tourWelcome(dogName, foundingNumber) : TOUR_STEPS[index - 1];

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="app-tour-title"
      aria-describedby="app-tour-body"
      onKeyDown={(e) => { if (e.key === 'Escape') finish(true); }}
      className="card fixed z-50 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-md p-5 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] lg:bottom-6 lg:left-[17rem] lg:translate-x-0"
    >
      {!isWelcome && (
        <p className="text-sm font-extrabold text-brown-mid">{index} of {TOUR_STEPS.length}</p>
      )}
      <h2 id="app-tour-title" ref={titleRef} tabIndex={-1} className="font-display text-2xl text-brown outline-none">
        {title}
      </h2>
      <p id="app-tour-body" className="mt-1 text-[15px] leading-snug text-brown">{body}</p>

      <div className="mt-4 flex items-center gap-2">
        {!isLast && (
          <button
            type="button"
            onClick={() => finish(true)}
            className="min-h-[44px] px-3 text-sm font-extrabold text-brown-mid underline underline-offset-2 hover:text-brown"
          >
            Skip
          </button>
        )}
        <span className="flex-1" />
        {!isWelcome && (
          <button type="button" onClick={() => go(index - 1)} className="btn-secondary min-h-[44px] !px-4 !py-2 text-sm">
            Back
          </button>
        )}
        <button
          type="button"
          onClick={() => (isLast ? finish(true) : go(index + 1))}
          className="btn-primary min-h-[44px] !px-5 !py-2 !text-lg"
        >
          {isWelcome ? 'Show me' : isLast ? 'Done' : 'Next'}
        </button>
      </div>
    </div>
  );
}
