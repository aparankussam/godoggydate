// mobile/components/ProUpsellCard.tsx
// The goDoggyDate Pro surface — mirrors web/components/ProUpsellCard.tsx.
// Shows Pro's value and (when configured) starts a monthly/annual checkout in
// the external browser, or — for an existing subscriber — a "manage plan" link
// to the Stripe billing portal. Founding Members see a grandfathered "Pro for
// life" state and no upsell.
//
// Honesty: the benefit list only names what Pro actually does now.
// The live checkout is env-gated (isProConfigured) so nothing half-works.

import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, secondaryButton } from '../constants/theme';
import { Glyph } from './pack/kit';
import { startProCheckout, openProPortal, isProConfigured, canOfferInAppPurchase } from '../lib/pro';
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

// No Pro-exclusive feature ships yet (everything built so far is free for
// everyone), so we don't pretend otherwise. The honest value today is a
// permanent founding spot and first access, nothing more.
const LIVE_BENEFIT = 'First access to every Pro feature as it ships';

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
      await startProCheckout(tier);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start checkout.');
    } finally {
      setBusy(false);
    }
  }

  async function handleManage() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await openProPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open billing.');
    } finally {
      setBusy(false);
    }
  }

  // ── Founding Member: grandfathered Pro for life ──────────────────────────
  if (isPro && (isFounding || source === 'founding')) {
    return (
      <View style={[styles.card, styles.foundingCard]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Glyph name="star" size={20} /><Text style={[styles.foundingTitle, { flexShrink: 1 }]}>Founding Member</Text></View>
        <Text style={styles.foundingBody}>
          You were here first, and your Founding Member badge is yours for good.
          Thank you for backing this early.
        </Text>
      </View>
    );
  }

  // ── Active subscriber: manage plan ───────────────────────────────────────
  if (isPro && source === 'subscription') {
    return (
      <View style={[styles.card, styles.activeCard]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Glyph name="paw" size={20} /><Text style={[styles.activeTitle, { flexShrink: 1 }]}>goDoggyDate Pro — active</Text></View>
        <Text style={styles.activeBody}>
          Thanks for going Pro. You get first access to everything we add to Pro, as it ships.
        </Text>
        {error && <Text style={styles.error}>{error}</Text>}
        {/* iOS: no link to the web billing page (Guideline 3.1.1). */}
        {canOfferInAppPurchase() && (
          <Pressable style={[styles.manageButton, busy && { opacity: 0.6 }]} onPress={handleManage} disabled={busy}>
            <Text style={styles.manageText}>{busy ? 'Opening…' : 'Manage plan'}</Text>
          </Pressable>
        )}
      </View>
    );
  }

  // ── Upsell ───────────────────────────────────────────────────────────────
  const savings = proAnnualSavingsPercent(early);

  return (
    <View style={[styles.card, styles.upsellCard]}>
      <View style={styles.upsellHeader}>
        <Text style={styles.upsellEyebrow}>{canOfferInAppPurchase() ? 'goDoggyDate Pro' : 'Included free'}</Text>
        <Text style={styles.upsellTitle}>Your dog’s whole life, in one place</Text>
      </View>

      <View style={styles.upsellBody}>
        {canOfferInAppPurchase() && <Text style={styles.benefit}>{LIVE_BENEFIT}</Text>}

        {!canOfferInAppPurchase() ? (
          // iOS: no in-app digital-goods sale (Guideline 3.1.1). Informational,
          // no purchase button, no mention of buying elsewhere, and no "Pro":
          // a paid tier the app can't sell is a question for App Review.
          <View style={styles.comingSoon}>
            <Text style={styles.comingSoonTitle}>Everything is free in the app today</Text>
            <Text style={styles.comingSoonBody}>
              Your dog’s Dogtype, life stage, milestones and the Playroom are all included.
            </Text>
          </View>
        ) : !configured ? null : (
          <>
            {/* Monthly / annual toggle */}
            <View style={styles.tierRow}>
              <Pressable
                style={[styles.tierOption, tier === 'monthly' && styles.tierOptionActive]}
                onPress={() => setTier('monthly')}
              >
                <Text style={styles.tierPrice}>{proMonthlyLabel(early)}</Text>
                <Text style={styles.tierSub}>billed monthly</Text>
              </Pressable>
              <Pressable
                style={[styles.tierOption, tier === 'annual' && styles.tierOptionActive]}
                onPress={() => setTier('annual')}
              >
                {savings > 0 && (
                  <View style={styles.saveBadge}>
                    <Text style={styles.saveBadgeText}>save {savings}%</Text>
                  </View>
                )}
                <Text style={styles.tierPrice}>{proAnnualLabel(early)}</Text>
                <Text style={styles.tierSub}>{proAnnualPerMonthLabel(early)}</Text>
              </Pressable>
            </View>

            {error && <Text style={styles.error}>{error}</Text>}

            <Pressable style={[styles.ctaButton, busy && { opacity: 0.6 }]} onPress={handleSubscribe} disabled={busy}>
              {busy ? (
                <ActivityIndicator color={colors.ink} />
              ) : (
                <Text style={styles.ctaText}>
                  {PRO_TRIAL_DAYS > 0 ? `Start ${PRO_TRIAL_DAYS}-day free trial` : 'Go Pro'}
                </Text>
              )}
            </Pressable>
            {/* Scoped to "new members": the server grants the trial only to
                customers who never subscribed (checkout route: !existingCustomerId),
                so a returning/churned member is billed immediately. Stripe
                Checkout shows each user their true terms before they pay. */}
            <Text style={styles.fineprint}>
              {PRO_TRIAL_DAYS > 0 ? `New members get ${PRO_TRIAL_DAYS} days free, then ` : ''}
              {tier === 'annual' ? proAnnualLabel(early) : proMonthlyLabel(early)}. Cancel anytime.
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, overflow: 'hidden', marginBottom: 20, borderWidth: 2, borderColor: colors.ink },
  error: { fontFamily: fonts.bold, fontSize: 12, color: colors.danger, marginTop: 8 },

  foundingCard: {
    backgroundColor: colors.cream,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  foundingTitle: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  foundingBody: { fontFamily: fonts.bold, fontSize: 14, color: colors.brownMid, lineHeight: 18, marginTop: 4 },

  activeCard: {
    backgroundColor: colors.cream,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  activeTitle: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  activeBody: { fontFamily: fonts.bold, fontSize: 14, color: colors.brownMid, lineHeight: 18, marginTop: 4 },
  manageButton: {
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: colors.ink,
    backgroundColor: colors.cream,
    borderRadius: radius.full,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 12,
  },
  manageText: { fontFamily: fonts.black, fontSize: 15, color: colors.brown },

  upsellCard: { backgroundColor: colors.cream },
  upsellHeader: { backgroundColor: colors.note, borderBottomWidth: 2, borderBottomColor: colors.ink, paddingHorizontal: 18, paddingVertical: 14 },
  upsellEyebrow: {
    fontFamily: fonts.black,
    fontSize: 13,
    color: colors.rose,
  },
  upsellTitle: { fontFamily: fonts.display, fontSize: 20, color: colors.brown, marginTop: 2 },
  upsellBody: { paddingHorizontal: 18, paddingVertical: 16 },
  benefit: { fontFamily: fonts.bold, fontSize: 14, color: colors.brownMid, lineHeight: 20 },
  comingSoon: {
    marginTop: 16,
    borderRadius: radius.md,
    backgroundColor: colors.creamDark,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  comingSoonTitle: { fontFamily: fonts.black, fontSize: 14, color: colors.brown },
  comingSoonBody: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brownMid,
    lineHeight: 17,
    marginTop: 2,
    textAlign: 'center',
  },
  tierRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  tierOption: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.cream,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  tierOptionActive: { borderWidth: 3.5, backgroundColor: colors.note },
  tierPrice: { fontFamily: fonts.black, fontSize: 14, color: colors.brown },
  tierSub: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid, marginTop: 1 },
  saveBadge: {
    position: 'absolute',
    top: -9,
    right: 8,
    backgroundColor: colors.kraft,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  saveBadgeText: { fontFamily: fonts.black, fontSize: 12, color: colors.brown },
  ctaButton: {
    ...secondaryButton,
    borderRadius: radius.full,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  ctaText: { fontFamily: fonts.black, fontSize: 15, color: colors.ink },
  fineprint: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid, textAlign: 'center', marginTop: 8 },
});
