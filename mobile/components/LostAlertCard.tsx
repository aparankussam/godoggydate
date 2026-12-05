// mobile/components/LostAlertCard.tsx
// A lost dog near you, pinned to the top of Neighbarkhood and styled as the
// emergency it is: photo, details, how long ago, and the two things a neighbor
// can do (report a sighting, share the poster). A dog found in the last day
// shows as "home" so the loop visibly closes. `compact` is the one-row form on
// the Neighbarkhood front screen. Mirrors web/components/LostAlertCard.tsx.

import { useEffect, useState } from 'react';
import { Image, Pressable, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import SirenBadge from './SirenBadge';
import { Glyph } from './pack/kit';
import { colors, fonts } from '../constants/theme';
import { lostAlertUrl, onHelpers, setHelping } from '../lib/lostDog';
import { lostFacts, timeAgo } from '../../shared/lostDog';
import { isFreshAlert } from '../../shared/postCards';
import { trackEvent } from '../lib/analytics';
import { openReportSheet } from '../lib/reports';
import { humanName } from '../../shared/safetyWording';

/** The "home safe" paw: one scale-in, still with reduce motion. */
function HomePaw() {
  const still = useReducedMotion();
  const scale = useSharedValue(still ? 1 : 0.2);
  useEffect(() => { if (!still) scale.value = withSpring(1, { damping: 7 }); }, [still, scale]);
  const grown = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={grown}><Glyph name="paw" size={28} color="#2E8B57" /></Animated.View>;
}

export default function LostAlertCard({ id, data, uid, compact }: { id: string; data: Record<string, unknown>; uid: string; compact?: boolean }) {
  const name = String(data.dogName ?? 'A dog');
  const found = data.status === 'found';
  const mine = data.ownerId === uid;
  const photo = typeof data.photoUrl === 'string' ? data.photoUrl : undefined;
  const createdMs = Number(data.createdAtMs ?? 0);
  const fresh = isFreshAlert(createdMs, Date.now());
  const [helpers, setHelpers] = useState({ count: 0, mine: false });
  useEffect(() => (found ? undefined : onHelpers(id, uid, setHelpers)), [id, uid, found]);
  const toggleHelping = () => {
    trackEvent('lost_helping', { on: !helpers.mine });
    setHelping(id, uid, !helpers.mine).catch(() => {});
  };
  const facts = lostFacts({
    breed: data.breed as string | undefined,
    size: data.size as string | undefined,
    markings: data.markings as string | undefined,
    microchipped: data.microchipped === true,
    medicines: Array.isArray(data.medicines) ? (data.medicines as string[]) : [],
    lastSeen: undefined,
    city: '',
    state: '',
  }).slice(0, 3);
  // Blocking hides the card at once; the next load leaves it out.
  const [blocked, setBlocked] = useState(false);
  // At large text sizes the pinned row stacks, so the buttons don't squeeze the words out.
  const largeText = useWindowDimensions().fontScale > 1.3;
  const ownerId = typeof data.ownerId === 'string' ? data.ownerId : '';
  const flag = !mine && !!ownerId && (
    <Pressable
      onPress={() => openReportSheet(
        { reporterId: uid, targetUserId: ownerId, source: 'lost', lostAlertId: id },
        { name, onBlocked: () => setBlocked(true) },
      )}
      style={styles.flag}
      accessibilityRole="button"
      accessibilityLabel={`Report or block ${humanName(name)}`}
    >
      <Glyph name="flag" size={20} />
    </Pressable>
  );

  async function share() {
    trackEvent('lost_feed_share', {});
    try { await Share.share({ message: `Lost dog near ${String(data.city ?? 'us')}: ${name}. Please look out and share. ${lostAlertUrl(id)}` }); } catch { /* cancelled */ }
  }

  if (blocked) return null;

  if (found) {
    return (
      <View style={[styles.card, styles.foundCard]}>
        <View style={styles.foundTop}>
          <Text style={styles.foundBanner}>🎉 HOME SAFE</Text>
          <HomePaw />
        </View>
        <Text style={styles.name}>{name} is home. Thank you, neighbors!</Text>
        {flag}
      </View>
    );
  }

  if (compact) {
    const lastSeen = data.lastSeen ? `Last seen: ${String(data.lastSeen)}` : '';
    const helping = helpers.count > 0 ? `${helpers.count} helping look` : '';
    return (
      <View style={[styles.card, styles.pinned]}>
        <Text style={styles.pinnedText}>Lost dog nearby · Pinned</Text>
        <View style={[styles.row, largeText && styles.rowStacked]}>
          <Pressable
            onPress={() => {
              if (mine) { router.push('/lost'); return; }
              trackEvent('lost_feed_sighting', {});
              router.push({ pathname: '/lost/[id]', params: { id } });
            }}
            style={[styles.rowMain, largeText && styles.rowMainStacked]}
            accessibilityRole="button"
            accessibilityLabel={[`Lost dog ${name}`, lastSeen, helping, mine ? 'Open your alert' : 'Open the alert'].filter(Boolean).join(', ')}
          >
            <SirenBadge live={fresh} />
            <View style={styles.rowText}>
              <Text style={styles.rowName} numberOfLines={largeText ? undefined : 1}>Lost: {name}</Text>
              {!!lastSeen && <Text style={styles.fact} numberOfLines={largeText ? undefined : 1}>{lastSeen}</Text>}
              {!!helping && <Text style={styles.helping}>{helping}</Text>}
            </View>
          </Pressable>
          {!mine && (
            <Pressable
              onPress={toggleHelping}
              style={[styles.rowHelp, helpers.mine && styles.helpBtnOn]}
              accessibilityRole="button"
              accessibilityLabel={`I’m helping look for ${name}`}
              accessibilityState={{ selected: helpers.mine }}
            >
              {helpers.mine && <Glyph name="check" size={16} color="#fff" />}
              <Text style={[styles.btnText, helpers.mine && styles.helpBtnOnText]}>I’m helping</Text>
            </Pressable>
          )}
          {flag}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card} accessible={false}>
      <View style={styles.banner}>
        <SirenBadge live={fresh} />
        <Text style={styles.bannerText}>LOST DOG{createdMs > 0 ? ` · ${timeAgo(createdMs, Date.now())}` : ''}</Text>
      </View>
      <View style={styles.body}>
        {photo ? <Image source={{ uri: photo }} style={styles.photo} accessibilityLabel={`Photo of ${name}`} /> : null}
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.name}>{name}</Text>
          {!!data.lastSeen && <Text style={styles.lastSeen}>Last seen: {String(data.lastSeen)}</Text>}
          {facts.map((f) => <Text key={f} style={styles.fact}>{f}</Text>)}
          {helpers.count > 0 && (
            <Text style={styles.helping}>🔦 {helpers.count} {helpers.count === 1 ? 'neighbor is' : 'neighbors are'} helping look</Text>
          )}
        </View>
        {flag}
      </View>
      {!mine && (
        <Pressable onPress={toggleHelping} accessibilityRole="button" accessibilityState={{ selected: helpers.mine }} style={[styles.helpBtn, helpers.mine && styles.helpBtnOn]}>
          <Text style={[styles.btnText, helpers.mine && styles.helpBtnOnText]}>{helpers.mine ? '✓ You’re helping look' : 'I’m helping look'}</Text>
        </Pressable>
      )}
      <View style={styles.actions}>
        {mine ? (
          <Pressable onPress={() => router.push('/lost')} style={[styles.btn, styles.btnPrimary]} accessibilityRole="button">
            <Text style={styles.btnPrimaryText}>Open your alert</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => { trackEvent('lost_feed_sighting', {}); router.push({ pathname: '/lost/[id]', params: { id } }); }}
            style={[styles.btn, styles.btnPrimary]}
            accessibilityRole="button"
          >
            <Text style={styles.btnPrimaryText}>I’ve seen this dog</Text>
          </Pressable>
        )}
        <Pressable onPress={share} style={styles.btn} accessibilityRole="button">
          <Text style={styles.btnText}>Share the poster</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 3, borderColor: colors.danger, borderRadius: 18, backgroundColor: colors.paper, overflow: 'hidden', marginBottom: 14 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.danger, paddingHorizontal: 12, paddingVertical: 6 },
  bannerText: { fontFamily: fonts.black, fontSize: 13, color: '#fff', letterSpacing: 0.6 },
  body: { flexDirection: 'row', gap: 12, padding: 12 },
  photo: { width: 88, height: 88, borderRadius: 12, borderWidth: 2, borderColor: colors.ink },
  name: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  lastSeen: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  fact: { fontFamily: fonts.bold, fontSize: 13, color: colors.brownMid },
  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  flag: { width: 44, height: 44, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center' },
  btn: { flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  btnPrimary: { backgroundColor: colors.danger, borderColor: colors.danger },
  btnText: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  btnPrimaryText: { fontFamily: fonts.black, fontSize: 14, color: '#fff' },
  helping: { fontFamily: fonts.black, fontSize: 13, color: colors.danger },
  helpBtn: { marginHorizontal: 12, marginBottom: 8, minHeight: 44, borderRadius: 22, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  helpBtnOn: { backgroundColor: colors.ink },
  helpBtnOnText: { color: '#fff' },
  pinned: { backgroundColor: '#FEF2F2', borderColor: colors.danger },
  pinnedText: { fontFamily: fonts.black, fontSize: 12, color: colors.ink, paddingHorizontal: 10, paddingTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 10 },
  rowMain: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowText: { flex: 1, minWidth: 0 },
  rowStacked: { flexWrap: 'wrap' },
  rowMainStacked: { flexBasis: '100%' },
  rowName: { fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  rowHelp: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 12, borderRadius: 22, borderWidth: 2, borderColor: colors.ink, justifyContent: 'center' },
  foundCard: { borderColor: '#2E8B57', backgroundColor: '#ECFDF5', padding: 12, gap: 4 },
  foundTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  foundBanner: { fontFamily: fonts.black, fontSize: 13, color: '#2E8B57', letterSpacing: 0.6 },
});
