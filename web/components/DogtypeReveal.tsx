'use client';
// web/components/DogtypeReveal.tsx
// The one-time celebratory REVEAL of a dog's Dogtype — shown right after the
// owner finishes onboarding / completes their profile. It's the emotional
// payoff before the shareable DogtypeCard: a short, self-contained CSS
// sequence (suspense build → the emoji + name + tagline burst in big → the four
// personality trait chips stagger in) capped by a "See my Dogtype" button.
// The memorable identity is the NAME + EMOJI; the personality is the 4 traits —
// there is deliberately no cryptic letter code anywhere in the reveal.
//
// It reads ONLY from a Dogtype already produced by computeDogtype (the same
// deterministic type the profile page will show), so it never invents a
// result of its own. Nothing here writes anywhere or claims a stat.
//
// Accessibility: honors prefers-reduced-motion by skipping the whole staged
// sequence and simply cross-fading the final state in. SSR-safe — every
// window/matchMedia touch is inside useEffect or a typeof guard.
//
// Share: the same Dogtype card image and /dogtype/<CODE> link that
// DogtypeSection shares, so the reveal moment can be shared on the spot (the
// iPhone reveal leads with this). The card is rendered off-screen for capture.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Dogtype } from '../../shared/dogtype';
import DogtypeCard from './DogtypeCard';
import { ShareIcon, StickerDog, PoleIcon } from './StickerBits';
import { shareOrDownloadCard } from '../lib/shareCard';
import { trackEvent } from '../lib/analytics';
import { feedback } from '../lib/feedback';

interface Props {
  dogtype: Dogtype;
  /** Called when the owner taps "See my Dogtype" (or the reveal is dismissed). */
  onDone: () => void;
  /** Optional — personalizes the intro line ("Bella, meet your Dogtype"). */
  dogName?: string;
  /** Optional — the dog's cover photo for the shared card (emoji otherwise). */
  photoUrl?: string;
  /** CSS object-position for that photo's cover crop. */
  photoFocus?: string;
  /** For visitors who haven't joined (the public quiz): makes creating a Pupfile
   *  the main action, with a close button; sharing drops to a link. */
  join?: { href: string; label: string; onClick: () => void };
}

// Animation anchors (ms). Kept in JS so the "reveal button" timer below stays in
// lockstep with the CSS animation-delays. The emoji + name land first (the
// payoff), then the four trait chips stagger in one after another.
const EMOJI_AT = 520;
const NAME_AT = 760;
const TAGLINE_AT = 980;
const CHIP_START = 1220;
const CHIP_STEP = 140;

export default function DogtypeReveal({ dogtype, onDone, dogName, photoUrl, photoFocus, join }: Props) {
  const [reduced, setReduced] = useState(false);
  const [showButton, setShowButton] = useState(false);
  const [sharing, setSharing] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const cardRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);

  const axes = dogtype.axes;
  const trimmedName = dogName?.trim() ?? '';
  const intro = trimmedName ? `${trimmedName}, meet your Dogtype` : 'Meet your Dogtype';
  // The quiz can run without a name; "My dog" reads right in a share caption.
  const shareName = trimmedName || 'My dog';

  // Same image, link and caption as DogtypeSection's share.
  async function handleShare() {
    if (!cardRef.current || sharing) return;
    setSharing(true);
    trackEvent('dogtype_share_click', { code: dogtype.code, from: 'reveal' });
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://godoggydate.com';
      const result = await shareOrDownloadCard(
        cardRef.current,
        `${shareName.toLowerCase().replace(/\s+/g, '-')}-dogtype.png`,
        {
          publicUrl: `${origin}/dogtype/${dogtype.code}`,
          dogName: shareName,
          shareTitle: `${shareName} is ${dogtype.name}`,
          shareText: `${shareName} is ${dogtype.name} ${dogtype.emoji} on GoDoggyDate. What's your dog's Dogtype?`,
        },
      );
      feedback.success();
      trackEvent('dogtype_shared', { code: dogtype.code, method: result, from: 'reveal' });
    } catch {
      /* non-critical — let them retry */
    } finally {
      setSharing(false);
    }
  }

  useEffect(() => {
    // Detect reduced-motion once on mount (SSR-safe: only runs client-side).
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setReduced(true);
      setShowButton(true);
      return;
    }

    // Full sequence: reveal the button only after the last trait chip has landed,
    // so the owner watches the whole payoff before being offered the exit.
    const sequenceEnd = CHIP_START + axes.length * CHIP_STEP + 700;
    const t = setTimeout(() => setShowButton(true), sequenceEnd);
    timers.current.push(t);

    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [axes.length]);

  // Keyboard and screen-reader users start inside the dialog rather than on the
  // page behind it, and land on "See my Dogtype" once the buttons appear.
  useEffect(() => {
    rootRef.current?.focus();
  }, []);
  useEffect(() => {
    if (showButton) doneRef.current?.focus();
  }, [showButton]);

  // Always dismissible (Escape) even before the button appears, and lock
  // background scroll while the full-screen overlay is up.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone(); };
    if (typeof window !== 'undefined') window.addEventListener('keydown', onKey);
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey);
      if (typeof document !== 'undefined') document.body.style.overflow = prevOverflow;
    };
  }, [onDone]);

  const anim = (name: string, delayMs: number): React.CSSProperties =>
    reduced ? { opacity: 1 } : { animation: `${name} 600ms ease-out ${delayMs}ms both` };

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-y-auto bg-sky bg-gingham px-6 text-center text-brown select-none focus:outline-none"
      style={{
        animation: reduced
          ? 'dtrFade 320ms ease-out both'
          : 'dtrFade 400ms ease-out both',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Your Dogtype is ${dogtype.name}`}
      ref={rootRef}
      tabIndex={-1}
    >
      {/* Scoped keyframes — self-contained so the component needs no globals.css
          edit. All are opacity/transform only, so they're cheap and GPU-friendly. */}
      <style>{`
        @keyframes dtrFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes dtrGlow {
          0%, 100% { opacity: 0.35; transform: scale(0.9) }
          50%      { opacity: 0.7;  transform: scale(1.05) }
        }
        @keyframes dtrChip {
          0%   { opacity: 0; transform: scale(0.6) translateY(8px) }
          70%  { opacity: 1; transform: scale(1.08) translateY(0) }
          100% { opacity: 1; transform: scale(1) translateY(0) }
        }
        @keyframes dtrBurst {
          0%   { opacity: 0; transform: scale(0.4) }
          70%  { opacity: 1; transform: scale(1.12) }
          100% { opacity: 1; transform: scale(1) }
        }
        @keyframes dtrRise {
          from { opacity: 0; transform: translateY(14px) }
          to   { opacity: 1; transform: translateY(0) }
        }
      `}</style>

      {/* Suspense glow behind the code — a soft pulsing halo during the build. */}
      {!reduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-72 w-72 rounded-full bg-paper/60 blur-3xl"
          style={{ animation: 'dtrGlow 1.6s ease-in-out 2', top: '28%' }}
        />
      )}

      {/* Intro line */}
      <p
        className="relative font-display text-2xl text-brown"
        style={anim('dtrRise', reduced ? 0 : 120)}
      >
        {intro}
      </p>

      {/* The payoff — emoji + name burst in big, the memorable identity. */}
      <div
        className="relative mt-5 flex h-36 w-36 items-center justify-center rounded-md border-2 border-dashed border-brown bg-note -rotate-3"
        aria-hidden="true"
        style={anim('dtrBurst', reduced ? 0 : EMOJI_AT)}
      >
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt="" className="h-full w-full rounded-[3px] object-cover" style={photoFocus ? { objectPosition: photoFocus } : undefined} />
        ) : (
          <StickerDog size={112} label="" />
        )}
      </div>
      <h2
        className="relative mt-4 font-display text-4xl font-normal leading-tight sm:text-5xl"
        style={anim('dtrRise', reduced ? 0 : NAME_AT)}
      >
        {dogtype.name}
      </h2>
      <p
        className="relative mt-2 max-w-xs text-base font-black text-brown-mid"
        style={anim('dtrRise', reduced ? 0 : TAGLINE_AT)}
      >
        {dogtype.tagline}
      </p>

      {/* The personality — the four trait chips stagger in one after another,
          the warm, self-explanatory read that replaces the old letter code. */}
      <div className="relative mt-6 flex max-w-xs flex-wrap items-center justify-center gap-2">
        {axes.map((a, i) => (
          <span
            key={a.key}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-brown bg-paper px-3 py-1 text-sm font-black text-brown shadow-[0_2px_0_rgba(42,31,74,0.2)]"
            style={anim('dtrChip', reduced ? 0 : CHIP_START + i * CHIP_STEP)}
          >
            <PoleIcon letter={a.pole.letter} /> {a.pole.label}
          </span>
        ))}
      </div>

      {join && (
        <button
          type="button"
          onClick={onDone}
          aria-label="Close and see the full result"
          className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border-2 border-brown bg-paper text-lg font-black"
        >
          ✕
        </button>
      )}

      {/* Share + exit — appear once the burst has landed (immediately in
          reduced mode). Share leads, as on the iPhone reveal. */}
      <div
        className={`relative mt-10 flex flex-col items-center gap-3 ${showButton ? '' : 'pointer-events-none'}`}
        style={{
          ...(reduced
            ? { opacity: showButton ? 1 : 0 }
            : { animation: showButton ? 'dtrRise 400ms ease-out both' : undefined, opacity: showButton ? 1 : 0 }),
        }}
        aria-hidden={!showButton}
      >
        {join && (
          <>
            <Link
              href={join.href}
              onClick={join.onClick}
              className="btn-primary flex min-h-[56px] items-center justify-center px-8 text-xl"
              tabIndex={showButton ? 0 : -1}
            >
              {join.label}
            </Link>
            <p className="-mt-1 text-sm font-black">Free. 3 photos and your city.</p>
            <button type="button" onClick={onDone} ref={doneRef} className="btn-secondary min-h-[48px] px-8 py-2.5" tabIndex={showButton ? 0 : -1}>
              See the full result
            </button>
          </>
        )}
        <button
          type="button"
          onClick={handleShare}
          disabled={sharing}
          className={join
            ? 'flex min-h-[44px] items-center justify-center gap-2 text-sm font-black underline decoration-2 underline-offset-[3px] disabled:opacity-70'
            : 'btn-primary flex min-h-[56px] items-center justify-center gap-2.5 px-8 text-xl disabled:opacity-70'}
          tabIndex={showButton ? 0 : -1}
        >
          {sharing ? 'Preparing…' : (<><ShareIcon size={22} />{trimmedName ? `Share ${trimmedName}'s Dogtype` : 'Share this Dogtype'}</>)}
        </button>
        {!join && (
          <button
            type="button"
            onClick={onDone}
            ref={doneRef}
            className="btn-secondary min-h-[48px] px-8 py-2.5"
            tabIndex={showButton ? 0 : -1}
          >
            See my Dogtype
          </button>
        )}
      </div>

      {/* Off-screen card, rendered only for html2canvas capture. text-left
          undoes the overlay's centring so it captures as on the profile. */}
      <div className="fixed -left-[9999px] top-0 text-left" aria-hidden="true">
        <DogtypeCard
          dogtype={dogtype}
          dogName={shareName}
          photoUrl={photoUrl}
          photoFocus={photoFocus}
          innerRef={cardRef}
        />
      </div>
    </div>
  );
}
