'use client';
// web/components/ProUpsellCard.tsx
// The goDoggyDate Pro surface: shows Pro's value and (when configured) starts a
// monthly/annual checkout, or — for an existing subscriber — a "manage plan"
// link to the Stripe billing portal. Founding Members see a grandfathered
// "Pro for life" state and no upsell.
//
// Honesty: the benefit list only names what Pro actually does now.
// The live checkout is env-gated (isProConfigured) so nothing half-works — until
// the founder sets the Stripe Prices + NEXT_PUBLIC_PRO_ENABLED, this shows the
// value with no checkout controls instead of a button that errors.

import { useState } from 'react';
import { startProCheckout, openProPortal, isProConfigured } from '../lib/pro';
import { trackEvent } from '../lib/analytics';
import {
  proMonthlyLabel,
  proAnnualLabel,
  proAnnualPerMonthLabel,
  proAnnualSavingsPercent,
  PRO_TRIAL_DAYS,
  type ProTier,
  isEarlyProPrice,
  type ProSource,
} from '../../shared/pro';
import { useFoundingState } from '../lib/founding';

interface Props {
  isPro: boolean;
  isFounding: boolean;
  source: ProSource;
}

// What Pro / Founding actually gets you TODAY. There is no Pro-exclusive feature
// live yet (everything built so far is free for everyone), so we don't pretend
// there is — the honest value right now is being
// first in line.
const LIVE_BENEFITS = [
  { emoji: '🚀', text: 'First access to every Pro feature as it ships' },
  { emoji: '💛', text: 'Directly back a solo-built app in its earliest days' },
];

export default function ProUpsellCard({ isPro, isFounding, source }: Props) {
  const [tier, setTier] = useState<ProTier>('annual');
  // Early price until member #1000; the checkout route decides the same way.
  const early = isEarlyProPrice(useFoundingState().count);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const configured = isProConfigured();

  async function handleSubscribe() {
    if (busy) return;
    setBusy(true);
    setError(null);
    trackEvent('pro_checkout_click', { tier });
    try {
      const url = await startProCheckout(tier);
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start checkout.');
      setBusy(false);
    }
  }

  async function handleManage() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const url = await openProPortal();
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open billing.');
      setBusy(false);
    }
  }

  // ── Founding Member: grandfathered Pro for life ──────────────────────────
  if (isPro && (isFounding || source === 'founding')) {
    return (
      <section className="card rounded-[1.8rem] bg-note px-5 py-4">
        <p className="text-sm font-bold text-brown">⭐ Founding Member — Pro for life</p>
        <p className="mt-1 text-xs leading-relaxed text-brown-mid">
          You were here first, so Pro is yours forever — everything we add to Pro, at no extra cost.
          Thank you for backing this early.
        </p>
      </section>
    );
  }

  // ── Active subscriber: manage plan ───────────────────────────────────────
  if (isPro && source === 'subscription') {
    return (
      <section className="card rounded-[1.8rem] bg-note px-5 py-4">
        <p className="text-sm font-bold text-brown">🐾 goDoggyDate Pro — active</p>
        <p className="mt-1 text-xs leading-relaxed text-brown-mid">
          Thanks for going Pro. You get first access to everything we add to Pro, as it ships.
        </p>
        {error && <p className="mt-2 text-xs text-brown">{error}</p>}
        <button
          type="button"
          onClick={handleManage}
          disabled={busy}
          className="btn-secondary mt-3 py-2 text-sm disabled:opacity-60"
        >
          {busy ? 'Opening…' : 'Manage plan'}
        </button>
      </section>
    );
  }

  // ── Upsell ───────────────────────────────────────────────────────────────
  const savings = proAnnualSavingsPercent(early);

  return (
    <section className="card rounded-[1.8rem] overflow-hidden">
      <div className="bg-cream px-5 py-4">
        <p className="text-xs font-bold text-brown">goDoggyDate Pro</p>
        <h2 className="font-display text-xl text-brown leading-tight">Your dog’s whole life, in one place</h2>
      </div>

      <div className="px-5 py-4">
        <ul className="flex flex-col gap-2">
          {LIVE_BENEFITS.map((b) => (
            <li key={b.text} className="flex items-start gap-2 text-sm text-brown-mid">
              <span aria-hidden="true">{b.emoji}</span>
              <span>{b.text}</span>
            </li>
          ))}
        </ul>

        {configured && (
          <>
            {/* Monthly / annual toggle */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTier('monthly')}
                className={`rounded-xl border-2 px-3 py-2.5 text-center transition-colors ${
                  tier === 'monthly' ? 'border-brown bg-note' : 'border-border bg-cream'
                }`}
              >
                <p className="text-sm font-bold text-brown">{proMonthlyLabel(early)}</p>
                <p className="text-xs text-brown-mid">billed monthly</p>
              </button>
              <button
                type="button"
                onClick={() => setTier('annual')}
                className={`relative rounded-xl border-2 px-3 py-2.5 text-center transition-colors ${
                  tier === 'annual' ? 'border-brown bg-note' : 'border-border bg-cream'
                }`}
              >
                {savings > 0 && (
                  <span className="absolute -top-2 right-2 rounded-full bg-gold px-2 py-0.5 text-[12px] font-bold text-brown">
                    save {savings}%
                  </span>
                )}
                <p className="text-sm font-bold text-brown">{proAnnualLabel(early)}</p>
                <p className="text-xs text-brown-mid">{proAnnualPerMonthLabel(early)}</p>
              </button>
            </div>

            {error && <p className="mt-2 text-xs text-brown">{error}</p>}

            <button
              type="button"
              onClick={handleSubscribe}
              disabled={busy}
              className="btn-primary w-full mt-3 disabled:opacity-60"
            >
              {busy ? 'Starting…' : PRO_TRIAL_DAYS > 0 ? `Start ${PRO_TRIAL_DAYS}-day free trial` : 'Go Pro'}
            </button>
            {/* Scoped to "new members": the server grants the trial only to
                customers who never subscribed (checkout route: !existingCustomerId),
                so a returning/churned member is billed immediately. Stripe
                Checkout shows each user their true terms before they pay. */}
            <p className="mt-2 text-center text-xs text-brown-mid">
              {PRO_TRIAL_DAYS > 0 ? `New members get ${PRO_TRIAL_DAYS} days free, then ` : ''}
              {tier === 'annual' ? proAnnualLabel(early) : proMonthlyLabel(early)}. Cancel anytime.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
