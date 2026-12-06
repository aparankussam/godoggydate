'use client';
// web/components/AppTour.tsx
// The first-run tour: a card above the tab bar (beside the rail on desktop)
// that walks the five tabs, really switching to each one, then a short
// finishing card on Discover. Tapping anywhere that leaves the step's page ends
// it. Mounted by AppLayoutShell. Mirrors mobile/components/AppTour.tsx.

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';
import { markTourSeen, TOUR_HREF, TOUR_STEPS, tourFinish, tourMove, tourWelcome, type PackView } from '../lib/tour';
import { Icon } from './icons';

interface Props {
  uid: string;
  dogName: string | undefined;
  onDone: () => void;
}

// 0 = welcome, 1..5 = the tabs, 6 = the finishing card back on Discover.
const LAST_STEP = TOUR_STEPS.length;
const FINISH = LAST_STEP + 1;
const hrefFor = (index: number) =>
  index === 0 || index === FINISH ? '/app' : TOUR_HREF[TOUR_STEPS[index - 1].tab];

export default function AppTour({ uid, dogName, onDone }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState(0);
  const [chip, setChip] = useState<PackView>('days');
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

  // Next (1) or Back (-1); on Pack it walks the three views first.
  function go(dir: 1 | -1) {
    // A step change is still loading: a second tap now would end the tour
    // when that page lands.
    if (pathname !== expectedPath.current) return;
    const next = tourMove({ index, chip }, dir);
    if (next.index === index) { pickChip(next.chip); return; }
    const path = hrefFor(next.index);
    expectedPath.current = path;
    setIndex(next.index);
    setChip(next.chip);
    const href = next.chip === 'days' ? path : `${path}?view=${next.chip}`;
    if (pathname !== href) router.push(href);
  }

  // Only the query string changes, so the tour stays open.
  function pickChip(view: PackView) {
    setChip(view);
    router.replace(view === 'days' ? '/app/pack' : `/app/pack?view=${view}`, { scroll: false });
  }

  // They tapped a tab or a link: the tour is over, and stays over.
  useEffect(() => {
    if (pathname !== expectedPath.current) finish(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a path change ends it
  }, [pathname]);

  useEffect(() => {
    titleRef.current?.focus();
  }, [index]);

  // A ring on the tab being explained (globals.css: [data-tour-pulse]).
  useEffect(() => {
    if (index < 1 || index > LAST_STEP) return undefined;
    const links = document.querySelectorAll(`nav a[href="${hrefFor(index)}"]`);
    links.forEach((a) => a.setAttribute('data-tour-pulse', ''));
    return () => links.forEach((a) => a.removeAttribute('data-tour-pulse'));
  }, [index]);

  const isWelcome = index === 0;
  const isFinish = index === FINISH;
  const step = isWelcome || isFinish ? null : TOUR_STEPS[index - 1];
  const welcome = tourWelcome(dogName, foundingNumber);
  const { title, body } = isWelcome ? welcome : isFinish ? tourFinish(dogName) : step!;
  const shownBody = step?.chips?.find((c) => c.view === chip)?.body ?? body;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="app-tour-title"
      aria-describedby="app-tour-body"
      onKeyDown={(e) => { if (e.key === 'Escape') finish(true); }}
      className="card fixed z-50 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-md p-5 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] lg:bottom-6 lg:left-[17rem] lg:translate-x-0"
    >
      <div key={index} className="animate-tour-in">
        {isWelcome && welcome.tag && (
          <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-brown px-3 py-1 text-[11px] font-black uppercase tracking-[0.14em] text-gold">
            <Icon name="paw" size={13} />
            {welcome.tag}
          </p>
        )}
        {step && (
          <div role="img" aria-label={`Step ${index} of ${LAST_STEP}`} className="mb-1.5 flex items-center gap-1.5">
            {TOUR_STEPS.map((s, i) => (
              <Icon
                key={s.tab}
                name="paw"
                size={i === index - 1 ? 17 : 13}
                className={i < index ? 'text-rose' : 'text-brown/25'}
              />
            ))}
          </div>
        )}
        <h2 id="app-tour-title" ref={titleRef} tabIndex={-1} className="font-display text-2xl text-brown outline-none">
          {title}
        </h2>
        {step?.chips && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {step.chips.map((c) => (
              <button
                key={c.view}
                type="button"
                aria-pressed={chip === c.view}
                onClick={() => pickChip(c.view)}
                className={`min-h-[36px] rounded-full border-2 border-brown px-3 text-sm font-extrabold transition-colors ${
                  chip === c.view ? 'bg-brown text-cream' : 'bg-cream text-brown hover:bg-cream-dark'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
        {/* The live region stays mounted so a chip's new line is read out; only the inner text fades in. */}
        <p id="app-tour-body" aria-live="polite" className="mt-2 text-[15px] leading-snug text-brown">
          <span key={chip} className={step?.chips ? 'animate-tour-in inline-block' : undefined}>{shownBody}</span>
        </p>
      </div>

      <div className="mt-4 flex items-center gap-2">
        {!isFinish && (
          <button
            type="button"
            onClick={() => finish(true)}
            className="min-h-[44px] px-3 text-sm font-extrabold text-brown-mid underline underline-offset-2 hover:text-brown"
          >
            Skip
          </button>
        )}
        <span className="flex-1" />
        {step && (
          <button type="button" onClick={() => go(-1)} className="btn-secondary min-h-[44px] !px-4 !py-2 text-sm">
            Back
          </button>
        )}
        <button
          type="button"
          onClick={() => (isFinish ? finish(true) : go(1))}
          className="btn-primary min-h-[44px] !px-5 !py-2 !text-lg"
        >
          {isWelcome ? 'Show me' : isFinish ? 'Let’s go' : 'Next'}
        </button>
      </div>
    </div>
  );
}
