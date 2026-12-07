'use client';
// web/components/discover/DropStack.tsx
// Today's drop: one card on top with the next peeking behind, thin bars for the
// count, and skip / WOOF (or "I'm in") / details. Dragging does what skip and
// the pink button do. Mirrors mobile/components/discover/DropStack.tsx.

import { useRef, useState, type PointerEvent } from 'react';
import { PawIcon } from '../DiscoverBits';
import { TreeIcon } from '../PackDayFlyer';
import { getHeroFocus, getHeroPhoto, resolveHeroIndex } from '../../lib/photos';
import type { DiscoverFeedDog } from '../../lib/discover';
import { dropReason, dropSticker, packDayWhenWord } from '../../../shared/todaysDrop';
import { formatPackDayWhen, goingSummary, type PackDay } from '../../../shared/packDay';

export type DropItem = { kind: 'dog'; dog: DiscoverFeedDog; outside: string | null } | { kind: 'day'; event: PackDay };

interface Props {
  /** Still to act on; the first is on top, the second peeks. */
  items: DropItem[];
  /** How many cards the drop holds today. */
  total: number;
  km: boolean;
  onSwipe: (dog: DiscoverFeedDog, action: 'like' | 'pass') => void;
  /** Opens the join sheet; the card stays until the join succeeds. */
  onJoin: (event: PackDay) => void;
  onHideDay: (event: PackDay) => void;
  onDetails: (item: DropItem) => void;
}

const FLY_MS = 280;
const keyOf = (item: DropItem) => (item.kind === 'dog' ? `dog:${item.dog.id}` : `day:${item.event.id}`);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const SIDE = 'flex h-[52px] w-[66px] shrink-0 flex-col items-center justify-center gap-px rounded-[18px] border-[2.5px] border-brown bg-cream pb-[5px] text-[12px] font-black leading-none shadow-[inset_0_-5px_0_#E3D6BA] outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2 active:translate-y-px';
const CARD = 'absolute inset-0 flex flex-col overflow-hidden rounded-[22px] border-[2.5px] border-brown shadow-[0_6px_0_rgba(42,31,74,0.18)]';
const STICKER = 'absolute left-3 top-7 max-w-[calc(100%-1.5rem)] -rotate-3 rounded-full border-2 border-brown bg-cream px-3 py-1 text-[13px] font-black text-brown shadow-[0_3px_0_rgba(42,31,74,0.25)] motion-reduce:rotate-0';

function Face({ item, km }: { item: DropItem; km: boolean }) {
  const [broken, setBroken] = useState(false);
  if (item.kind === 'day') {
    const { event } = item;
    return (
      <div className="relative flex h-full flex-col items-center justify-center gap-2 overflow-hidden bg-[#EAF3DE] px-5 pt-12 text-center text-[#27500A]">
        <span className={STICKER}>Pack Day · {packDayWhenWord(event.localDate, new Date())}</span>
        <TreeIcon size={64} />
        <h3 className="line-clamp-3 font-display text-[30px] leading-[1.05] [overflow-wrap:anywhere]">{event.title}</h3>
        <p className="line-clamp-2 text-[15px] font-black [overflow-wrap:anywhere]">{event.placeName}</p>
        <p className="text-[14px] font-extrabold">{formatPackDayWhen(event)}</p>
        <p className="text-[14px] font-extrabold">{goingSummary(event)}</p>
      </div>
    );
  }
  const { dog } = item;
  const photo = getHeroPhoto(dog.photos, resolveHeroIndex(dog));
  const sticker = item.outside ?? dropSticker(dog.age, dog.distanceMiles, km);
  return (
    <div className="flex h-full flex-col bg-cream text-brown">
      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-note">
        {photo && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={`Photo of ${dog.name}`} draggable={false} onError={() => setBroken(true)} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: getHeroFocus(dog) }} />
        ) : (
          <PawIcon size={72} />
        )}
        {sticker && <span className={STICKER}>{sticker}</span>}
      </div>
      <div className="border-t-[2.5px] border-brown px-4 py-2">
        <h3 className="truncate font-display text-[28px] leading-tight">{dog.name}</h3>
        <p className="truncate text-[14px] font-extrabold text-brown-mid">{dropReason(dog.compat.reasons, dog.breed)}</p>
      </div>
    </div>
  );
}

export default function DropStack({ items, total, km, onSwipe, onJoin, onHideDay, onDetails }: Props) {
  const [drag, setDrag] = useState(0);
  const [leaving, setLeaving] = useState<{ key: string; right: boolean } | null>(null);
  const start = useRef<number | null>(null);
  const busy = useRef(false); // a second tap while the card flies off must not swipe the next one

  const [top, next] = items;
  if (!top) return null;
  const key = keyOf(top);
  const name = top.kind === 'dog' ? top.dog.name : top.event.title;
  const flying = leaving?.key === key ? leaving : null;
  const at = Math.min(total, Math.max(1, total - items.length + 1));

  function act(right: boolean) {
    if (busy.current) return;
    setDrag(0);
    // Joining opens a sheet, so the card stays.
    if (right && top.kind === 'day') { onJoin(top.event); return; }
    const done = () => {
      busy.current = false;
      setLeaving(null);
      if (top.kind === 'dog') onSwipe(top.dog, right ? 'like' : 'pass');
      else onHideDay(top.event);
    };
    busy.current = true;
    // No flight with reduce motion, but a double click still must not reach the next card.
    if (reducedMotion()) { done(); busy.current = true; window.setTimeout(() => { busy.current = false; }, FLY_MS); return; }
    setLeaving({ key, right });
    window.setTimeout(done, FLY_MS);
  }

  function down(e: PointerEvent<HTMLDivElement>) {
    if (busy.current || e.button !== 0) return;
    start.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (start.current !== null) setDrag(e.clientX - start.current);
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    if (start.current === null) return;
    const dx = e.clientX - start.current;
    start.current = null;
    if (Math.abs(dx) > e.currentTarget.offsetWidth / 3) act(dx > 0);
    else setDrag(0);
  }
  function cancel() {
    start.current = null;
    setDrag(0);
  }

  const x = flying ? (flying.right ? '130%' : '-130%') : `${drag}px`;
  const tilt = reducedMotion() ? 0 : flying ? (flying.right ? 14 : -14) : -1.5 + drag / 24;

  return (
    <section aria-label="Today’s drop" data-tour-top={top.kind}>
      <div data-tour-target="drop-card" className="relative h-[clamp(260px,44dvh,420px)]">
        {next && (
          <div aria-hidden="true" className={`${CARD} drop-peek`}>
            <Face key={keyOf(next)} item={next} km={km} />
          </div>
        )}
        <div
          key={key}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
          className={`${CARD} drop-top cursor-grab touch-pan-y select-none ${start.current === null ? 'drop-settle' : ''} ${flying ? 'drop-flying' : ''}`}
          style={{ transform: `translateX(${x}) rotate(${tilt}deg)` }}
        >
          <Face item={top} km={km} />
          {flying?.right && (
            <span aria-hidden="true" className="drop-stamp absolute left-1/2 top-1/3 rounded-xl border-4 border-brown bg-primary px-4 py-1 font-display text-[40px] leading-none text-brown">WOOF!</span>
          )}
        </div>
        <div role="img" aria-label={`Card ${at} of ${total}`} className="pointer-events-none absolute inset-x-4 top-3 z-10 flex -rotate-[1.5deg] gap-1 motion-reduce:rotate-0">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full border border-brown ${i < at ? 'bg-primary' : 'bg-cream'}`} />
          ))}
        </div>
      </div>
      <p aria-live="polite" className="sr-only">{name}, card {at} of {total}</p>
      <div className="mt-3 flex items-center gap-2.5">
        <button type="button" onClick={() => act(false)} aria-label={`Skip ${name}`} className={SIDE}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2A1F4A" strokeWidth="4.6" strokeLinecap="round"><path d="M5.5 5.5l13 13M18.5 5.5l-13 13" /></svg>
          Skip
        </button>
        <button
          type="button" onClick={() => act(true)}
          data-tour-target={top.kind === 'dog' ? 'drop-woof' : undefined}
          aria-label={top.kind === 'dog' ? `WOOF at ${name}` : `I'm in: ${name}`}
          className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-full border-[2.5px] border-brown bg-primary pb-[5px] font-display text-[28px] leading-none text-brown shadow-[inset_0_-6px_0_#D63A6B] outline-none hover:brightness-105 focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2 active:translate-y-px"
        >
          <PawIcon size={25} />
          {top.kind === 'dog' ? 'WOOF' : 'I’m in'}
        </button>
        <button type="button" onClick={() => { if (!busy.current) onDetails(top); }} aria-label={`Details for ${name}`} className={SIDE}>
          <svg aria-hidden="true" width="20" height="18" viewBox="0 0 24 22">
            <rect x="1.5" y="2.5" width="21" height="17" rx="3.5" fill="#2A1F4A" />
            <circle cx="7.8" cy="9.3" r="2.5" fill="#FFF9EC" />
            <path d="M13 8h5.5M13 11.6h4M5.5 15.4h13" fill="none" stroke="#FFF9EC" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
          Details
        </button>
      </div>
    </section>
  );
}
