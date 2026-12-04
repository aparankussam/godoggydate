'use client';
// web/components/FoundingPackSection.tsx
// The homepage founding offer (/#founding): the visitor's likely number, the
// spots around it and one action, with live counts from counters/foundingPack:
// real scarcity, not a fake countdown timer. Free for #1–50, $39 for #51–150.
// If the counter can't be read, there is no number and no button.

import { getFoundingMemberLink } from '../lib/entitlements';
import { useProEntitlement } from '../lib/useProEntitlement';
import {
  FOUNDING_FREE_SPOTS,
  FOUNDING_PAID_SPOTS,
  FOUNDING_REFUND_LINE,
  FOUNDING_TOTAL,
  foundingSpotsLeft,
  priceLadder,
  useFoundingState,
} from '../lib/founding';
import { pawTrail } from '../../shared/foundingTrail';
import { trackEvent } from '../lib/analytics';

interface Props {
  signedInUserId: string | null;
  /** Free spots, or no offer to show: send them to make a Pupfile. */
  onClaimFreeSpot: () => void;
  /** $39 offer while signed out: sign in first, then resume checkout. */
  onRequireAuth: () => void;
}

// The tag and the visitor's paw wear the logo dog's brown, so pink stays for the action.
const PUP = '#C4540C';

function Paw({ n, number }: { n: number; number: number }) {
  const you = n === number;
  const taken = n < number;
  return (
    <svg
      viewBox="0 0 40 40"
      className={you ? 'h-16 w-16 drop-shadow-[0_4px_0_#8F3C08] sm:h-[72px] sm:w-[72px]' : 'h-[22px] w-[22px] sm:h-[26px] sm:w-[26px]'}
    >
      <circle
        cx="20"
        cy="20"
        r="18.5"
        fill={taken ? '#2A1F4A' : you ? PUP : 'none'}
        stroke="#2A1F4A"
        strokeWidth={you ? 2 : 1.5}
        strokeDasharray={!you && !taken ? '3 4' : undefined}
        opacity={!you && !taken ? 0.55 : 1}
      />
      <g fill={taken || you ? '#FFF9EC' : '#2A1F4A'} opacity={!you && !taken ? 0.2 : 1}>
        <ellipse cx="20" cy="25" rx="8" ry="6.5" />
        <ellipse cx="9.5" cy="19" rx="3.3" ry="4.2" />
        <ellipse cx="15.5" cy="12" rx="3.3" ry="4.4" />
        <ellipse cx="24.5" cy="12" rx="3.3" ry="4.4" />
        <ellipse cx="30.5" cy="19" rx="3.3" ry="4.2" />
      </g>
    </svg>
  );
}

function PawRow({ number, end, left }: { number: number; end: number; left: number }) {
  const { numbers, more } = pawTrail(number, end);
  return (
    <div
      role="img"
      aria-label={`Number ${number} is next. ${left} spots left.`}
      className="mt-4 flex items-start justify-center gap-1 sm:gap-1.5"
    >
      {numbers.map((n) => (
        <div key={n} className={`flex flex-col items-center gap-1 ${n === number ? 'mx-1 sm:mx-2' : ''}`}>
          <div className={`flex h-[76px] items-center ${n === number ? 'motion-safe:animate-bob' : ''}`}>
            <Paw n={n} number={number} />
          </div>
          {n === number ? (
            <span className="whitespace-nowrap rounded-full bg-brown px-2.5 py-0.5 text-xs font-black text-paper">
              You&apos;re next?
            </span>
          ) : (
            <span className="text-[11px] font-bold text-brown-mid">#{n}</span>
          )}
        </div>
      ))}
      {more > 0 && <span className="flex h-[76px] items-center text-xs font-black text-brown">+{more}</span>}
    </div>
  );
}

function DogTag({ number }: { number: number }) {
  return (
    <svg viewBox="0 0 118 132" aria-hidden="true" className="mx-auto h-[76px] w-[68px] origin-top motion-safe:animate-swing sm:h-[90px] sm:w-20">
      <circle cx="59" cy="16" r="12" fill="none" stroke="#2A1F4A" strokeWidth="5" />
      <circle cx="59" cy="75" r="52" fill={PUP} stroke="#2A1F4A" strokeWidth="4" />
      <circle cx="59" cy="75" r="43" fill="none" stroke="#2A1F4A" strokeWidth="2" strokeDasharray="3 5" />
      <circle cx="59" cy="33" r="5" fill="#FFF9EC" stroke="#2A1F4A" strokeWidth="2.5" />
      <text x="59" y="92" textAnchor="middle" fill="#FFF9EC" className="font-display" fontSize={number > 99 ? 34 : 42}>
        #{number}
      </text>
    </svg>
  );
}

export default function FoundingPackSection({ signedInUserId, onClaimFreeSpot, onRequireAuth }: Props) {
  const { count, phase } = useFoundingState();
  const pro = useProEntitlement(signedInUserId);
  // Anyone who already has Pro (or is a Founding Member) is offered nothing, so
  // nobody pays twice.
  const hasPro = !pro.loading && pro.isPro;
  const free = phase === 'free';
  const paid = phase === 'paid';
  const open = (free || paid) && count !== null;
  const number = (count ?? 0) + 1;
  const left = count === null ? 0 : foundingSpotsLeft(count);
  const price = priceLadder(null);
  // Signed out still shows the $39 button (sign-in resumes checkout).
  const canBuy =
    paid && Boolean(process.env.NEXT_PUBLIC_FOUNDING_MEMBER_PAYMENT_LINK?.trim()) && !pro.loading && !pro.isPro;

  function handleFoundingMemberClick() {
    trackEvent('founding_member_cta_click', { source: 'homepage' });
    if (!signedInUserId) {
      onRequireAuth();
      return;
    }
    const link = getFoundingMemberLink(signedInUserId);
    if (link) window.open(link, '_blank', 'noopener,noreferrer');
  }

  const stages = [
    {
      title: 'Free',
      range: `#1–${FOUNDING_FREE_SPOTS}`,
      note: free ? 'open now' : phase ? 'all taken' : '',
      now: free,
    },
    {
      title: '$39 once',
      range: `#${FOUNDING_FREE_SPOTS + 1}–${FOUNDING_TOTAL}`,
      note: paid ? 'open now' : free ? 'opens next' : phase ? 'all taken' : '',
      now: paid,
    },
    { title: 'Closed', range: `after #${FOUNDING_TOTAL}`, note: 'for good', now: false },
  ];

  return (
    <section id="founding" className="py-12">
      <div className="mx-auto max-w-lg px-4 text-center sm:px-6">
        <div className="inline-flex -rotate-2 items-center rounded-md border-2 border-brown bg-[#FF5C8D] px-4 py-1.5 shadow-[0_2px_0_rgba(42,31,74,0.28)]">
          <span className="text-sm font-black text-brown">Founding Members</span>
        </div>

        <div className="card mt-4 px-3 py-5 sm:px-6">
          {open && !hasPro ? (
            <>
              <DogTag number={number} />
              <h2 className="mt-1 text-balance font-display text-3xl text-brown">
                Your dog could be Founding Member #{number}
              </h2>
              <p className="mt-2 font-black text-brown">
                Pro for life,{' '}
                <span className="rounded-md bg-[#FF5C8D] px-1.5">{free ? 'FREE' : '$39 once'}</span>
                {free ? ` for the first ${FOUNDING_FREE_SPOTS}` : ', no renewal'}
              </p>
              <PawRow number={number} end={free ? FOUNDING_FREE_SPOTS : FOUNDING_TOTAL} left={left} />
              <p className="mt-2 font-display text-2xl text-rose">
                Only {left} {free ? 'free ' : ''}
                {left === 1 ? 'spot' : 'spots'} left{free ? '' : ' at $39'}
              </p>
              <p className="text-sm font-black text-brown">
                {free ? `After #${FOUNDING_FREE_SPOTS}, Pro for life costs $39.` : `After #${FOUNDING_TOTAL}, founding closes for good.`}
              </p>
              {free && (
                <button type="button" onClick={onClaimFreeSpot} className="btn-primary mt-4 w-full max-w-xs">
                  Claim my free spot
                </button>
              )}
              {canBuy && (
                <button type="button" onClick={handleFoundingMemberClick} className="btn-primary mt-4 w-full max-w-xs">
                  Become a Founding Member
                </button>
              )}
              <p className="mt-3 text-sm font-bold text-brown-mid">
                {free ? 'No payment. Finish your dog’s Pupfile, with 3 photos and your city.' : FOUNDING_REFUND_LINE}
              </p>
            </>
          ) : (
            <>
              <h2 className="text-balance font-display text-3xl text-brown">
                {hasPro ? 'You already have Pro' : phase === 'closed' ? 'Founding is closed' : 'Become a Founding Member'}
              </h2>
              <p className="mt-2 font-bold text-brown-mid">
                {phase === 'closed'
                  ? `All ${FOUNDING_TOTAL} Founding Member spots are taken.`
                  : `The first ${FOUNDING_FREE_SPOTS} join free, the next ${FOUNDING_PAID_SPOTS} pay $39 once, and then it closes for good.`}
              </p>
            </>
          )}
          {/* No claim or buy button: still give a way to start a Pupfile. */}
          {!hasPro && !free && !canBuy && (
            <button type="button" onClick={onClaimFreeSpot} className="btn-secondary mt-4 w-full max-w-xs">
              Create your dog&apos;s Pupfile
            </button>
          )}
          {phase !== 'closed' && (
            <p className="mt-3 flex justify-center gap-5 border-t-2 border-dashed border-border pt-3 text-sm font-black text-brown">
              <span>✓ Pro for life</span>
              <span>✓ Numbered badge</span>
            </p>
          )}
        </div>

        <ul className="mt-6 grid grid-cols-3 divide-x-2 divide-brown overflow-hidden rounded-2xl border-2 border-brown bg-paper">
          {stages.map((stage) => (
            <li key={stage.title} className={`px-1 py-2 text-xs text-brown ${stage.now ? 'bg-[#FF5C8D]' : ''}`}>
              <span className="block font-display text-lg">{stage.title}</span>
              <span className="block font-bold">{stage.range}</span>
              <span className={`block ${stage.now ? 'font-black' : 'font-bold'}`}>{stage.note}</span>
            </li>
          ))}
        </ul>

        <p className="mt-3 text-xs font-bold leading-relaxed text-brown">
          Pro limits aren&apos;t switched on yet, so everything in the app is free today. Later prices, not on sale yet:{' '}
          {price[2].price} up to member #1000, then {price[3].price}. AI features keep fair daily limits. Future paid
          services aren&apos;t included.
        </p>
      </div>
    </section>
  );
}
