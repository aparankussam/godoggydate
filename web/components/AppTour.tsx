'use client';
// web/components/AppTour.tsx
// The first-run tour as a moving spotlight: the screen dims, a hole opens round
// the real thing being explained (the drop card, a Pack view tab, Zoomies, the
// siren...), and a navy bubble points at it. Between stops the hole glides and
// the page scrolls to the next one, with paw prints along the way. A story bar
// shows the five pages, each filling in parts. A first run ends on the WOOF
// button: tapping it likes the dog and closes the tour. Mounted by
// AppLayoutShell. Mirrors mobile/components/AppTour.tsx.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';
import {
  finale, markTourSeen, stepPast, storyFill, TOUR_HREF, TOUR_PAGES, TOUR_STOPS, tourFinish, tourWelcome, WOOF_STOP,
  type TourStop, type TourTab,
} from '../lib/tour';
import { Icon } from './icons';

interface Props {
  uid: string;
  dogName: string | undefined;
  /** Asked for again from Pupfile settings: end on the card, never WOOF. */
  replay: boolean;
  onDone: () => void;
}

interface Rect { top: number; left: number; width: number; height: number }
type Stop = TourStop & { tab: TourTab; page: number; part: number };

// 0 = welcome, 1..N = the stops, N+1 = the finale (WOOF or the closing card).
const LAST_STOP = TOUR_STOPS.length;
const FINISH = LAST_STOP + 1;
const WOOF: Stop = { ...WOOF_STOP, tab: 'discover', page: TOUR_PAGES.length - 1, part: 0 };

const PAD = 6; // breathing room round the spotlit element
const GAP = 14; // bubble to spotlight, arrow included
const EDGE = 12;
// 280: Skip, Back and Next fit on one row inside the border.
const WIDTH = { small: 280, large: 340 } as const;
const MISSING_AFTER = 1500; // ms on the page before an absent target counts as missing
// The rotated square's two outer edges carry the bubble's cream outline.
const ARROW_EDGES = { above: 'border-b-2 border-r-2', below: 'border-t-2 border-l-2', right: 'border-b-2 border-l-2' } as const;

const stopAt = (index: number): Stop | null => TOUR_STOPS[index - 1] ?? null;
const hrefOf = (s: Stop | null) => (s ? `${TOUR_HREF[s.tab]}${s.query ? `?${s.query}` : ''}` : '/app');
const pathOf = (s: Stop | null) => (s ? TOUR_HREF[s.tab] : '/app');

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The visible element for a stop: its data-tour-target, or for tabs the nav link. */
function findTarget(s: Stop): HTMLElement | null {
  const sel = s.target === 'tab-matches' ? `nav a[href="${TOUR_HREF.matches}"]` : `[data-tour-target="${s.target}"]`;
  return Array.from(document.querySelectorAll<HTMLElement>(sel)).find((el) => el.getBoundingClientRect().width > 0) ?? null;
}

function rectOf(el: HTMLElement): Rect {
  const r = el.getBoundingClientRect();
  return { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
}

const sameRect = (a: Rect | null, b: Rect | null) =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

type Side = 'above' | 'below' | 'right' | 'over';

/** Where the bubble and its arrow go. Null hole: centred. `over` sits inside a tall card's bottom edge. */
function place(hole: Rect | null, vw: number, vh: number, wanted: number, tipH: number, canOver: boolean):
  { tip: CSSProperties; arrow: CSSProperties | null; side: Side | null } {
  const width = Math.min(wanted, vw - EDGE * 2);
  if (!hole) return { tip: { width, left: (vw - width) / 2, top: '50%', transform: 'translateY(-50%)' }, arrow: null, side: null };
  const cx = hole.left + hole.width / 2;
  const cy = hole.top + hole.height / 2;
  // The desktop rail: a target hugging the left edge gets the bubble beside it.
  if (hole.left + hole.width < vw * 0.3 && vw >= 1024) {
    const top = Math.min(Math.max(cy - 48, 72), vh - Math.max(tipH, 200) - EDGE);
    return { tip: { width, left: hole.left + hole.width + GAP, top }, arrow: { left: -8, top: cy - top - 7 }, side: 'right' };
  }
  const left = Math.min(Math.max(cx - width / 2, EDGE), vw - width - EDGE);
  const arrowLeft = Math.min(Math.max(cx - left - 7, 18), width - 32);
  const fitsAbove = hole.top - GAP - tipH >= EDGE;
  const fitsBelow = hole.top + hole.height + GAP + tipH <= vh - EDGE;
  const preferAbove = cy > vh / 2;
  let side: Side = preferAbove ? 'above' : 'below';
  if (preferAbove && !fitsAbove && fitsBelow) side = 'below';
  else if (!preferAbove && !fitsBelow && fitsAbove) side = 'above';
  else if (!fitsAbove && !fitsBelow && canOver) side = 'over';
  // Pinned to the screen's foot, not the card's: inside the card it hid the dog's face.
  if (side === 'over') return { tip: { width, left, bottom: EDGE }, arrow: null, side };
  return side === 'above'
    ? { tip: { width, left, bottom: vh - hole.top + GAP }, arrow: { left: arrowLeft, bottom: -8 }, side }
    : { tip: { width, left, top: hole.top + hole.height + GAP }, arrow: { left: arrowLeft, top: -8 }, side };
}

const centre = (r: Rect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

export default function AppTour({ uid, dogName, replay, onDone }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState(0);
  // Only at the finale: WOOF on a first run with a dog on top, otherwise the card.
  const [ending, setEnding] = useState<'woof' | 'card' | null>(null);
  const [foundingNumber, setFoundingNumber] = useState<number | null>(null);
  const [hole, setHole] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [tipH, setTipH] = useState(180);
  const [paws, setPaws] = useState<{ key: number; from: { x: number; y: number }; to: { x: number; y: number } } | null>(null);
  const expectedPath = useRef('/app');
  const titleRef = useRef<HTMLHeadingElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const missing = useRef(new Set<number>());
  const lastDir = useRef<1 | -1>(1);
  const lastHole = useRef<Rect | null>(null);
  const prevIndex = useRef(0);
  const reduced = useRef(false);

  useEffect(() => { reduced.current = reducedMotion(); }, []);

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

  // Next (1) or Back (-1), past any stop whose target never showed.
  function go(dir: 1 | -1) {
    if (index === FINISH && dir === 1) { finish(true); return; }
    const next = stepPast(index, dir, (i) => missing.current.has(i));
    if (next === index) return;
    // A stop change is still loading: a second tap now would end the tour
    // when that page lands.
    if (pathname !== expectedPath.current) return;
    lastDir.current = dir;
    const s = next === FINISH ? null : stopAt(next);
    const path = pathOf(s);
    expectedPath.current = path;
    setEnding(null);
    setIndex(next);
    // On the same page only the query string changes, so the tour stays open.
    if (path === pathname) router.replace(hrefOf(s), { scroll: false });
    else router.push(hrefOf(s));
  }

  // They left the stop's page some other way (browser Back): the tour is over.
  useEffect(() => {
    if (pathname !== expectedPath.current) finish(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a path change ends it
  }, [pathname]);

  // At the finale, look at what's on top of today's drop once Discover is up.
  useEffect(() => {
    if (index !== FINISH || ending || pathname !== '/app') return undefined;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const top = document.querySelector('[data-tour-top]')?.getAttribute('data-tour-top');
      const kind = top === 'dog' || top === 'day' ? top : null;
      if (kind || Date.now() - startedAt > MISSING_AFTER) setEnding(finale(replay, kind));
    }, 100);
    return () => window.clearInterval(timer);
  }, [index, ending, pathname, replay]);

  const step = index === FINISH ? (ending === 'woof' ? WOOF : null) : stopAt(index);

  useEffect(() => {
    titleRef.current?.focus();
  }, [index, ending]);

  // Follow the spotlit element as pages load, scroll and resize; scroll it to the
  // middle once; give up on it after MISSING_AFTER and move on.
  // shortcut: polls every 250ms while open; swap for observers if it ever shows up in a profile.
  useLayoutEffect(() => {
    let scrolled = false;
    let shownAt: number | null = null;
    const update = () => {
      setViewport((prev) => (prev.w === window.innerWidth && prev.h === window.innerHeight ? prev : { w: window.innerWidth, h: window.innerHeight }));
      if (!step) { setHole(null); return; }
      if (pathname !== expectedPath.current) return;
      shownAt ??= Date.now();
      const el = findTarget(step);
      if (step === WOOF) {
        // The drop can change under the finale; never leave a hole over a Pack Day's "I'm in".
        const top = document.querySelector('[data-tour-top]')?.getAttribute('data-tour-top');
        if (finale(replay, top === 'dog' ? 'dog' : top === 'day' ? 'day' : null, !!el) === 'card') {
          setEnding('card');
          return;
        }
      }
      if (!el) {
        if (index !== FINISH && Date.now() - shownAt > MISSING_AFTER) {
          missing.current.add(index);
          go(lastDir.current);
        }
        return;
      }
      if (!scrolled) {
        scrolled = true;
        if (step.target !== 'tab-matches') el.scrollIntoView({ block: 'center', behavior: reduced.current ? 'auto' : 'smooth' });
      }
      const next = rectOf(el);
      setHole((prev) => (sameRect(prev, next) ? prev : next));
    };
    update();
    const timer = window.setInterval(update, 250);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per stop; a later go() uses this render's index
  }, [index, pathname, ending]);

  // Paw prints along the way whenever the hole hops to a new stop.
  useEffect(() => {
    if (!hole) return;
    const from = lastHole.current;
    const hopped = prevIndex.current !== index;
    lastHole.current = hole;
    prevIndex.current = index;
    if (from && hopped && !reduced.current) setPaws({ key: index, from: centre(from), to: centre(hole) });
  }, [hole, index]);
  // Cleared on its own clock: the hole keeps re-measuring while the page scrolls.
  useEffect(() => {
    if (!paws) return undefined;
    const t = window.setTimeout(() => setPaws(null), 700);
    return () => window.clearTimeout(t);
  }, [paws]);

  // The finale's WOOF: let the page's own click run first, then close.
  const woofReady = step?.target === 'drop-woof' && !!hole;
  useEffect(() => {
    if (!woofReady) return undefined;
    const el = findTarget(WOOF);
    if (!el) return undefined;
    const onClick = (e: Event) => {
      // Same button node turns into "I'm in" if a Pack Day lands on top: swallow that click before React sees it.
      if (el.getAttribute('data-tour-target') !== 'drop-woof') {
        e.preventDefault();
        e.stopPropagation();
        setEnding('card');
        return;
      }
      window.setTimeout(() => finish(false), 0);
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one listener while the finale shows
  }, [woofReady]);

  // Measure the bubble so placement knows whether it fits above or below.
  useLayoutEffect(() => {
    const h = tipRef.current?.offsetHeight;
    if (h && h !== tipH) setTipH(h);
  }, [index, ending, viewport.w, tipH]);

  const isWelcome = index === 0;
  const isCard = index === FINISH && ending === 'card';
  const isWoof = step?.target === 'drop-woof';
  const pending = index === FINISH && !ending; // waiting to see what's on top of the drop
  const welcome = tourWelcome(dogName, foundingNumber);
  const { title, body } = isWelcome ? welcome : isCard ? tourFinish(dogName) : step ?? { title: '', body: '' };
  const spot = step ? hole : null;
  const { tip, arrow, side } = place(spot, viewport.w, viewport.h, WIDTH[step?.size ?? 'large'], tipH, step?.target === 'drop-card');
  const fill = storyFill(index);
  const page = step && !isWoof ? TOUR_PAGES[step.page] : null;

  // Stories: the left third goes back, the rest moves on.
  function tapScreen(e: MouseEvent) {
    if (!step || isWoof) return;
    go(e.clientX < window.innerWidth / 3 ? -1 : 1);
  }

  // At WOOF the dimmed screen is four panes round the hole, so the button itself gets the tap.
  const panes: CSSProperties[] | null = isWoof && spot
    ? [
        { top: 0, left: 0, right: 0, height: Math.max(spot.top, 0) },
        { top: spot.top + spot.height, left: 0, right: 0, bottom: 0 },
        { top: spot.top, left: 0, width: Math.max(spot.left, 0), height: spot.height },
        { top: spot.top, left: spot.left + spot.width, right: 0, height: spot.height },
      ]
    : null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[60]"
      onKeyDown={(e) => {
        if (e.key === 'Escape') finish(true);
        else if (step && !isWoof && e.key === 'ArrowRight') go(1);
        else if (step && e.key === 'ArrowLeft') go(-1);
      }}
    >
      {/* Catches taps on the dimmed screen, so the page beneath stays put. */}
      {panes
        ? panes.map((style, i) => <div key={i} aria-hidden="true" className="pointer-events-auto absolute" style={style} />)
        : <div aria-hidden="true" onClick={tapScreen} className={`pointer-events-auto absolute inset-0 ${spot ? '' : 'bg-[#140E28]/70'}`} />}

      {spot && (
        <div
          aria-hidden="true"
          className="tour-spot absolute rounded-2xl"
          style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
        />
      )}

      {paws && [0.25, 0.5, 0.75].map((t, i) => (
        <span
          key={`${paws.key}-${i}`}
          aria-hidden="true"
          className="tour-paw absolute text-cream"
          style={{
            left: paws.from.x + (paws.to.x - paws.from.x) * t,
            top: paws.from.y + (paws.to.y - paws.from.y) * t,
            animationDelay: `${i * 90}ms`,
            ['--paw-turn' as string]: `${i % 2 ? 18 : -18}deg`,
          }}
        >
          <Icon name="paw" size={18} />
        </span>
      ))}

      {isWoof && spot && !reduced.current && Array.from({ length: 8 }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="tour-bone absolute text-gold"
          style={{ left: spot.left + ((i * 37) % Math.max(spot.width, 1)), top: Math.max(spot.top - 24 - (i % 3) * 14, 8), animationDelay: `${i * 40}ms` }}
        >
          <Icon name="bone" size={20} />
        </span>
      ))}

      {!pending && (
        <div
          ref={tipRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-tour-title"
          aria-describedby="app-tour-body"
          className="tour-tip pointer-events-auto absolute rounded-3xl border-2 border-cream bg-brown p-5 text-cream shadow-[0_18px_40px_rgba(20,14,40,0.45)]"
          style={tip}
        >
          {arrow && side && side !== 'over' && (
            <span aria-hidden="true" className={`absolute h-3.5 w-3.5 rotate-45 border-cream bg-brown ${ARROW_EDGES[side]}`} style={arrow} />
          )}
          {/* The story bar: one segment per page, filling in parts. In the bubble, so it never covers the page. */}
          {index > 0 && (
            <div aria-hidden="true" className="mb-3 flex gap-1">
              {TOUR_PAGES.map((p, i) => (
                <span key={p.tab} className="h-1 flex-1 overflow-hidden rounded-full bg-cream/30">
                  <span className="tour-segment block h-full rounded-full bg-cream" style={{ width: `${fill[i] * 100}%` }} />
                </span>
              ))}
            </div>
          )}
          <div key={`${index}-${ending ?? ''}`} className="animate-tour-in">
            {isWelcome && welcome.tag && (
              <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-gold px-3 py-1 text-[11px] font-black uppercase tracking-[0.14em] text-brown">
                <Icon name="paw" size={13} />
                {welcome.tag}
              </p>
            )}
            {page && step && (
              <p className="sr-only">Page {step.page + 1} of {TOUR_PAGES.length}, stop {step.part + 1} of {page.stops.length}.</p>
            )}
            <h2 id="app-tour-title" ref={titleRef} tabIndex={-1} className="font-display text-2xl text-cream outline-none">
              {title}
            </h2>
            <p id="app-tour-body" aria-live="polite" className="mt-1.5 text-[15px] leading-snug text-cream/90">
              {body}
            </p>
            {isWoof && <p className="sr-only">Tap WOOF, or press Done.</p>}
          </div>

          <div className="mt-4 flex items-center gap-2">
            {/* Skip lives here, not up top, where it would cover the page's own buttons. */}
            {!isCard && (
              <button
                type="button"
                onClick={() => finish(true)}
                className="min-h-[44px] px-2 text-sm font-extrabold text-cream/80 underline underline-offset-2 hover:text-cream"
              >
                {/* At WOOF, "Skip" read as quitting; this ends the tour without liking anyone. */}
                {isWelcome ? 'Not now' : isWoof ? 'Done' : 'Skip'}
              </button>
            )}
            <span className="flex-1" />
            {step && (
              <button
                type="button"
                onClick={() => go(-1)}
                className="min-h-[44px] rounded-full border-2 border-cream/40 px-4 text-sm font-extrabold text-cream hover:border-cream"
              >
                Back
              </button>
            )}
            {!isWoof && (
              <button
                type="button"
                onClick={() => (isCard ? finish(true) : go(1))}
                className="btn-primary min-h-[44px] !px-5 !py-2 !text-lg"
              >
                {isWelcome ? 'Show me' : isCard ? 'Let’s go' : 'Next'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
