'use client';
// web/components/FoundingPackSection.tsx
// The price ladder on the homepage (/#founding), with live counts from
// counters/foundingPack: real scarcity, not a fake countdown timer. Only two
// steps have an action here: claim a free spot (#1–50) and pay $39 (#51–150).
// If the counter can't be read, prices show without counts or buttons.

import { getFoundingMemberLink } from '../lib/entitlements';
import { useProEntitlement } from '../lib/useProEntitlement';
import {
  FOUNDING_OFFER_BODY,
  FOUNDING_OFFER_HEADING,
  FOUNDING_REFUND_LINE,
  priceLadder,
  useFoundingState,
} from '../lib/founding';
import { getFoundingPackPitch } from '../shared/utils/stripe';
import { trackEvent } from '../lib/analytics';

interface Props {
  signedInUserId: string | null;
  /** Free spots: send them to make a dog profile. */
  onClaimFreeSpot: () => void;
  /** $39 offer while signed out: sign in first, then resume checkout. */
  onRequireAuth: () => void;
}

export default function FoundingPackSection({ signedInUserId, onClaimFreeSpot, onRequireAuth }: Props) {
  const { count, phase } = useFoundingState();
  const pitch = getFoundingPackPitch();
  const pro = useProEntitlement(signedInUserId);
  // Signed out still shows the offer (sign-in resumes checkout). Signed in, hide
  // it for anyone who already has Pro or is already a Founding Member, so nobody
  // pays twice.
  const showFoundingOffer =
    phase === 'paid' &&
    Boolean(process.env.NEXT_PUBLIC_FOUNDING_MEMBER_PAYMENT_LINK?.trim()) &&
    !pro.loading &&
    !pro.isPro;

  if (!pitch) return null;

  function handleFoundingMemberClick() {
    trackEvent('founding_member_cta_click', { source: 'homepage' });
    if (!signedInUserId) {
      onRequireAuth();
      return;
    }
    const link = getFoundingMemberLink(signedInUserId);
    if (link) window.open(link, '_blank', 'noopener,noreferrer');
  }

  return (
    <section id="founding" className="py-16">
      <div className="max-w-2xl mx-auto px-6 text-center">
        <div className="inline-flex items-center gap-2 bg-paper border-2 border-brown rounded-md px-4 py-1.5 mb-5 -rotate-2 shadow-[0_2px_0_rgba(42,31,74,0.28)]">
          <span className="text-sm font-black text-brown">Founding Members</span>
        </div>
        <h2 className="font-display text-3xl md:text-4xl text-brown mb-3">
          {pitch}
        </h2>

        <ul className="mt-6 grid gap-3 text-left sm:grid-cols-2">
          {priceLadder(count).map((step) => {
            // Only the first two steps can be taken today: checkout doesn't sell the later prices yet.
            const onSale = step.id === 'GDD50' || step.id === 'GDD100';
            const open = onSale && step.open;
            return (
            <li key={step.id} className={`card px-5 py-4 ${open ? 'ring-4 ring-brown' : ''}`}>
              {step.id !== 'STANDARD' && (
                <div className="mb-1 flex items-center justify-between gap-2 text-xs font-black text-brown-mid">
                  <span>{step.id}</span>
                  {open && <span className="rounded-md bg-brown px-2 py-0.5 text-paper">open now</span>}
                </div>
              )}
              <p className="font-display text-xl text-brown">{step.price}</p>
              <p className="text-sm text-brown-mid">{step.who}</p>
              {step.spotsLeft !== null && (
                <p className="mt-1 text-sm font-bold text-brown">
                  {step.spotsLeft > 0 ? `${step.spotsLeft} spots left` : 'All taken'}
                </p>
              )}
              {!onSale && <p className="mt-1 text-xs font-bold text-brown-mid">Not on sale yet</p>}
            </li>
            );
          })}
        </ul>
        {!showFoundingOffer && (
          <p className="mt-4 text-sm font-bold text-brown">
            Pro limits aren&apos;t switched on yet, so everything in the app is free today.
          </p>
        )}

        {phase === 'free' && (
          <button onClick={onClaimFreeSpot} className="btn-secondary mt-5 text-base px-7 py-3.5">
            Claim a free spot
          </button>
        )}

        {showFoundingOffer && (
          <div className="mt-10 card px-6 py-6">
            <h3 className="font-display text-2xl text-brown">{FOUNDING_OFFER_HEADING}</h3>
            <p className="mt-1 text-xs font-black text-brown">GDD100 applied: no code to type</p>
            <p className="mt-2 text-sm leading-relaxed text-brown-mid">{FOUNDING_OFFER_BODY}</p>
            <p className="mt-2 text-sm leading-relaxed text-brown-mid">{FOUNDING_REFUND_LINE}</p>
            <button
              onClick={handleFoundingMemberClick}
              className="btn-secondary mt-5 text-base px-7 py-3.5"
            >
              {FOUNDING_OFFER_HEADING}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
