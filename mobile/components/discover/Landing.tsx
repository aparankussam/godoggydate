// mobile/components/discover/Landing.tsx
// What Discover opens on, and what it shows when the cards run out: the logo, a
// due reminder, a greeting, the radar and its one button, fresh barks and new
// toys. Mirrors web/components/discover/Landing.tsx.

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { colors, fonts } from '../../constants/theme';
import type { SavedDogProfile } from '../../../shared/profile';
import { countLine, greeting, landingButton, radiusText, usesKm, waitingLine } from '../../../shared/discoverLanding';
import { skippedBackMessage } from '../../../shared/skips';
import type { CityPost } from '../../../shared/cityFeed';
import { DISCOVER_RADIUS_OPTIONS, milesBetween, type DiscoverDog } from '../../lib/discover';
import { fetchMatches, type MatchItem } from '../../lib/matches';
import { deviceLocale, loadFreshBarks, takeFirstOpenToday } from '../../lib/discoverLanding';
import { getBlockedUserIds } from '../../lib/blocks';
import { getHeroPhoto } from '../../lib/photos';
import { resolveHeroIndex } from '../../lib/coverPhoto';
import { resetPasses } from '../../lib/matching';
import { trackEvent } from '../../lib/analytics';
import { getPushPermissionState, maybeAskForPushPermission } from '../../lib/push';
import AnimatedLogo from '../AnimatedLogo';
import TodayPanel from '../TodayPanel';
import DogTradingCard from '../DogTradingCard';
import { PawIcon, PrimaryButton, StickerDog, Tape } from '../sticker';
import RadiusChips from './RadiusChips';
import Radar, { type RadarDog } from './Radar';
import { FreshBarks, NewToys } from './Strips';
import { joinLocalWaitlist, leaveLocalWaitlist, readWaitlistMemo } from './waitlist';

interface Props {
  uid: string;
  profile: SavedDogProfile;
  /** Dogs still to meet. */
  dogs: DiscoverDog[];
  /** The last load failed and there is nothing to show from before. */
  failed: boolean;
  radiusApplied: boolean;
  radiusMiles: number;
  /** The radius `dogs` were loaded with. */
  loadedRadius: number;
  /** Dogs in range already swiped, for when there is nobody left to meet. */
  seen: number;
  /** Distances of dogs to meet beyond the radius. */
  beyondRadiusMiles: number[];
  onRadius: (miles: number) => void;
  /** Opens the cards, with `first` on top when given. */
  onSniff: (first?: DiscoverDog) => void;
  /** Skipped dogs in range; null until a deck has loaded. */
  skippedIds: string[] | null;
  checking: boolean;
  lastCheckedLabel: string | null;
  onCheckAgain: () => void;
  onInvite: () => void;
  onShareCard: () => void;
  sharingCard: boolean;
  recruitCardRef: RefObject<View | null>;
}

const LOGO_WIDTH = 168;

export default function Landing({
  uid, profile, dogs, failed, radiusApplied, radiusMiles, loadedRadius, seen, beyondRadiusMiles, onRadius, onSniff,
  skippedIds, checking, lastCheckedLabel, onCheckAgain, onInvite, onShareCard, sharingCard, recruitCardRef,
}: Props) {
  const km = usesKm(deviceLocale());
  const dogName = profile.name?.trim() || 'your dog';
  const city = profile.city?.trim() || '';
  const heroPhoto = getHeroPhoto(profile.photos, resolveHeroIndex(profile));
  const [showRadius, setShowRadius] = useState(false);
  const [skippedBusy, setSkippedBusy] = useState(false);

  // The logo plays on the first Discover open of the day, and not again.
  const [playLogo, setPlayLogo] = useState<boolean | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void takeFirstOpenToday().then(setPlayLogo);
  }, []);

  // Motion runs only while the radar can be seen: this tab showing, not scrolled past.
  const [focused, setFocused] = useState(true);
  const [scrolledPast, setScrolledPast] = useState(false);
  const radarBottom = useRef(Number.MAX_SAFE_INTEGER);
  const radarTop = useRef(0);
  const { height: screenHeight } = useWindowDimensions();
  const scrollY = useRef(0);
  const checkVisible = () => setScrolledPast(scrollY.current > radarBottom.current || scrollY.current + screenHeight < radarTop.current);

  const [barks, setBarks] = useState<CityPost[]>([]);
  // Matched dogs aren't in the deck; the radar shows the ones in range wagging.
  const [matches, setMatches] = useState<MatchItem[]>([]);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      let active = true;
      fetchMatches(uid)
        .then((list) => { if (active) setMatches(list); })
        .catch(() => { /* the radar just shows no matches */ });
      if (city) {
        getBlockedUserIds(uid)
          .then((blocked) => loadFreshBarks(city, blocked))
          .then(({ open }) => { if (active) setBarks(open.slice(0, 4)); })
          .catch(() => { /* the strip stays as it was */ });
      }
      return () => { active = false; setFocused(false); };
    }, [uid, city]),
  );

  const [waitlisted, setWaitlisted] = useState(false);
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  const [waitlistNote, setWaitlistNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readWaitlistMemo(uid).then((memo) => {
      if (!cancelled) setWaitlisted(!!memo);
    });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  async function handleJoinWaitlist() {
    if (waitlistBusy) return;
    setWaitlistBusy(true);
    setWaitlistNote(null);
    try {
      const result = await joinLocalWaitlist(uid);
      setWaitlisted(true);
      trackEvent('waitlist_joined', { position: result.position, already: result.alreadyJoined });
      // The one push is useless without notifications, so offer them now.
      let state = await getPushPermissionState();
      if (state === 'undetermined') {
        state = await maybeAskForPushPermission(uid, { title: 'Want to know when a neighbor joins?' });
      } else if (state === 'granted') {
        await maybeAskForPushPermission(uid); // registers this device's token
      }
      setWaitlistNote(
        state === 'granted'
          ? 'We’ll send one notification when a neighbor joins.'
          : state === 'unavailable'
            ? 'Notifications aren’t available on this device, so check back here.'
            : 'Notifications are off, so check back here. You can allow them in Settings.',
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setWaitlistNote(
        /city and state/i.test(message)
          ? 'Add a city and state to your dog’s profile first, so we know where to look.'
          : 'We couldn’t add you just now. Check your connection and try again.',
      );
    } finally {
      setWaitlistBusy(false);
    }
  }

  async function handleLeaveWaitlist() {
    if (waitlistBusy) return;
    setWaitlistBusy(true);
    try {
      await leaveLocalWaitlist();
      setWaitlisted(false);
      setWaitlistNote(null);
    } catch {
      setWaitlistNote('We couldn’t take you off the list just now. Try again.');
    } finally {
      setWaitlistBusy(false);
    }
  }

  async function handleSniffAgain() {
    if (!skippedIds?.length || skippedBusy) return;
    setSkippedBusy(true);
    try {
      const count = await resetPasses(uid, skippedIds);
      trackEvent('passed_dogs_reset', { count });
      Alert.alert(skippedBackMessage(count));
    } catch (error) {
      console.warn('Failed to bring back skipped dogs', error);
      Alert.alert('We couldn’t bring back your skipped dogs', 'Check your connection and try again.');
    } finally {
      setSkippedBusy(false);
    }
  }

  const measured = dogs.filter((d) => radiusApplied && d.distanceMiles !== undefined).length;
  const others = dogs.filter((d) => !(radiusApplied && d.distanceMiles !== undefined));
  const state = profile.state?.trim().toUpperCase() ?? '';
  const place = (others.length && others.every((d) => d.locality === 'city') ? city : state) || city || 'your area';
  const walkers = new Set(barks.filter((p) => p.template === 'walk_buddy').map((p) => p.authorUid));
  const nearbyMatches: RadarDog[] = radiusApplied ? matches.flatMap(({ dog }) => {
    const other = dog.profile;
    if (!other || other.memorialSince || dogs.some((d) => d.id === dog.id)) return [];
    const distanceMiles = milesBetween(profile, other);
    if (distanceMiles < 0 || distanceMiles > loadedRadius) return [];
    return [{ id: dog.id, name: dog.name, size: other.size, distanceMiles, joinedAt: other.createdAt, photo: dog.heroPhoto, matched: true, walking: walkers.has(dog.id) }];
  }) : [];
  const line = countLine({
    within: measured,
    elsewhere: dogs.length - measured,
    range: radiusApplied ? `within ${radiusText(loadedRadius, km)}` : null,
    place,
    seen,
  });
  const button = landingButton({
    dogs: dogs.length,
    fartherMiles: radiusApplied ? beyondRadiusMiles : [],
    radiusMiles: loadedRadius,
    options: DISCOVER_RADIUS_OPTIONS,
    waitlisted,
  });
  const waiting = waitingLine(dogs.length, barks.length);

  const radar: RadarDog[] = [
    ...dogs.map((d) => ({
      id: d.id, name: d.name, size: d.size, joinedAt: d.joinedAt, walking: walkers.has(d.id),
      distanceMiles: radiusApplied ? d.distanceMiles ?? -1 : -1,
      photo: getHeroPhoto(d.photos, resolveHeroIndex(d)),
    })),
    ...nearbyMatches,
  ];

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.wrap}
      scrollEventThrottle={100}
      onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; checkVisible(); }}
    >
      <View style={styles.logo}>
        {playLogo !== null && <AnimatedLogo width={LOGO_WIDTH} autoPlay={playLogo} loop={false} />}
      </View>

      <View style={styles.reminder}><TodayPanel dogId={uid} /></View>

      <View style={styles.hello}>
        <Polaroid photo={heroPhoto} name={dogName} moving={focused} />
        <View style={styles.helloText}>
          <Text style={styles.helloTitle} accessibilityRole="header">{greeting(new Date().getHours())},{'\n'}{dogName}</Text>
          {waiting && !failed ? <Text style={styles.helloSub}>{waiting}</Text> : null}
        </View>
      </View>

      {!failed && (
        <View
          style={styles.nearby}
          onLayout={(e) => {
            radarTop.current = e.nativeEvent.layout.y;
            radarBottom.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
            checkVisible();
          }}
        >
          <Text style={styles.nearbyTitle} accessibilityRole="header">Who’s nearby</Text>
          <Radar
            dogs={radar}
            km={km}
            moving={focused && !scrolledPast}
            onDog={(dog) => (dog.matched ? router.push({ pathname: '/pack/dog/[uid]', params: { uid: dog.id } }) : onSniff(dogs.find((d) => d.id === dog.id)))}
            onMore={() => onSniff()}
          />
          <Text style={styles.count}>{line}</Text>
          {radiusApplied && (
            <>
              <Pressable onPress={() => setShowRadius((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showRadius }} style={styles.radiusLink}>
                <Text style={styles.textBtnText}>Within {radiusText(radiusMiles, km)}</Text>
              </Pressable>
              {showRadius && <RadiusChips value={radiusMiles} km={km} onChange={(miles) => { setShowRadius(false); onRadius(miles); }} />}
            </>
          )}
        </View>
      )}

      <View style={styles.action}>
        {failed ? (
          <Text style={styles.helper}>We couldn’t check for dogs. Check your connection and try again.</Text>
        ) : button.kind === 'sniff' || button.kind === 'widen' ? (
          <PrimaryButton
            label="Start sniffing"
            icon={<PawIcon size={22} />}
            onPress={() => { if (button.kind === 'widen') onRadius(button.miles); onSniff(); }}
          />
        ) : button.kind === 'waitlist' ? (
          <>
            <PrimaryButton
              label={waitlistBusy ? 'Adding you…' : 'Tell me when neighbors join'}
              onPress={handleJoinWaitlist}
              disabled={waitlistBusy}
              icon={<MaterialCommunityIcons name="bell" size={22} color={colors.ink} />}
            />
            {!waitlistNote && <Text style={styles.helper}>We’ll send one notification when a neighbor joins.</Text>}
          </>
        ) : (
          <Pressable
            onPress={handleLeaveWaitlist}
            disabled={waitlistBusy}
            accessibilityRole="button"
            accessibilityLabel="Neighbor alerts on. Turn off"
            style={[styles.alerts, waitlistBusy && styles.busy]}
          >
            <MaterialCommunityIcons name="bell" size={18} color="#27500A" />
            <Text style={styles.alertsText}>Neighbor alerts on</Text>
          </Pressable>
        )}
        {waitlistNote ? <Text style={styles.helper} accessibilityLiveRegion="polite">{waitlistNote}</Text> : null}
      </View>

      {skippedIds && skippedIds.length > 0 ? (
        <Pressable onPress={handleSniffAgain} disabled={skippedBusy} accessibilityRole="button" style={[styles.skipped, skippedBusy && styles.busy]}>
          <Text style={styles.checkText}>{skippedIds.length} skipped · Sniff again</Text>
        </Pressable>
      ) : null}

      <FreshBarks barks={barks} />
      <NewToys uid={uid} dogName={dogName} />

      {/* With nobody to sniff: ways to grow the neighbourhood. */}
      {(dogs.length === 0 || failed) && (
        <>
          {/* Recruit Card: the polaroid on screen, the real Trading Card off-screen for the export. */}
          {profile && (
            <View style={styles.recruit}>
              <View style={styles.recruitPolaroid}>
                <Tape width={46} height={15} angle={4} style={{ top: -8, left: 44 }} />
                <View style={styles.recruitPhoto}>
                  {heroPhoto ? (
                    <Image source={{ uri: heroPhoto }} style={StyleSheet.absoluteFill} accessibilityLabel={dogName} />
                  ) : (
                    <View style={styles.recruitNoPhoto}>
                      <StickerDog size={70} label={`${dogName}, drawn`} />
                    </View>
                  )}
                </View>
                <Text style={styles.recruitName} numberOfLines={1}>
                  {dogName}
                </Text>
              </View>
              <View style={styles.recruitSide}>
                <Text style={styles.recruitText}>The more locals join, the sooner {dogName} finds a playdate.</Text>
                {/* Hand-built paper button so a long name wraps instead of clipping. */}
                <Pressable
                  onPress={onShareCard}
                  disabled={sharingCard}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: sharingCard, busy: sharingCard }}
                  style={({ pressed }) => [styles.shareBtn, pressed && { transform: [{ translateY: 1 }] }, sharingCard && { opacity: 0.6 }]}
                >
                  <View pointerEvents="none" style={styles.shareEdge} />
                  <MaterialCommunityIcons name="export-variant" size={19} color={colors.ink} />
                  <Text style={styles.shareBtnText} numberOfLines={2}>
                    {sharingCard ? 'Preparing…' : `Share ${dogName}’s Card`}
                  </Text>
                </Pressable>
                <Pressable onPress={onInvite} accessibilityRole="button" style={styles.textBtn}>
                  <Text style={styles.textBtnText}>Or send a link instead</Text>
                </Pressable>
              </View>
              <View style={styles.offscreen} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <DogTradingCard ref={recruitCardRef} profile={profile} />
              </View>
            </View>
          )}

          {/* A genuine re-query; the time says when the last one finished. */}
          <View style={styles.checkRow}>
            <Pressable
              onPress={onCheckAgain}
              disabled={checking}
              accessibilityRole="button"
              style={[styles.checkBtn, checking && { opacity: 0.6 }]}
            >
              <PawIcon size={16} />
              <Text style={styles.checkText}>{checking ? 'Checking…' : 'Check again'}</Text>
            </Pressable>
            {lastCheckedLabel ? <Text style={styles.lastChecked}>Last checked {lastCheckedLabel}</Text> : null}
          </View>
        </>
      )}
    </ScrollView>
  );
}

/** The dog's photo, taped up and swaying a little. Still with Reduce Motion. */
function Polaroid({ photo, name, moving }: { photo: string | null; name: string; moving: boolean }) {
  const reduce = useReducedMotion();
  const angle = useSharedValue(-4);
  const run = moving && !reduce;
  useEffect(() => {
    if (!run) { angle.value = -4; return; }
    const swing = { duration: 2500, easing: Easing.inOut(Easing.sin) };
    angle.value = withRepeat(withSequence(withTiming(-1, swing), withTiming(-6, swing)), -1);
    return () => cancelAnimation(angle);
  }, [run, angle]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));
  return (
    <Animated.View style={[styles.polaroid, style]}>
      <Tape width={44} height={14} angle={-4} style={{ top: -8, left: 20 }} />
      <View style={styles.polaroidPhoto}>
        {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} accessibilityLabel={`Photo of ${name}`} /> : <PawIcon size={34} />}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 28 },
  logo: { alignSelf: 'center', minHeight: 92 },
  reminder: { marginHorizontal: -14, marginTop: 8 },
  hello: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 },
  helloText: { flex: 1 },
  helloTitle: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: colors.ink },
  helloSub: { marginTop: 4, fontFamily: fonts.bold, fontSize: 14, color: colors.brownMid },
  polaroid: {
    width: 84, padding: 6, paddingBottom: 12, backgroundColor: colors.paper, borderRadius: 6, borderWidth: 1.5, borderColor: colors.ink,
    shadowColor: colors.ink, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.22, shadowRadius: 8, elevation: 4,
  },
  polaroidPhoto: { height: 72, borderRadius: 3, backgroundColor: colors.note, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  nearby: { marginTop: 16, backgroundColor: colors.paper, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 6, gap: 4 },
  nearbyTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.ink, marginBottom: 4 },
  count: { fontFamily: fonts.black, fontSize: 15, color: colors.ink, textAlign: 'center' },
  radiusLink: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  action: { marginTop: 16 },
  helper: { marginTop: 8, textAlign: 'center', fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.ink },
  alerts: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 2, borderColor: '#27500A', backgroundColor: '#EAF3DE' },
  alertsText: { fontFamily: fonts.black, fontSize: 14, color: '#27500A' },
  busy: { opacity: 0.6 },
  skipped: { alignSelf: 'center', marginTop: 12, minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper },
  textBtn: { minHeight: 44, justifyContent: 'center' },
  textBtnText: {
    fontFamily: fonts.black,
    fontSize: 13,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  recruit: { marginTop: 26, flexDirection: 'row', alignItems: 'center', gap: 16, paddingLeft: 4 },
  recruitPolaroid: {
    width: 136,
    padding: 6,
    paddingBottom: 2,
    backgroundColor: colors.paper,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.ink,
    transform: [{ rotate: '-5deg' }],
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 4,
  },
  recruitPhoto: {
    height: 120,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: '#5B4A3A',
    overflow: 'hidden',
  },
  recruitNoPhoto: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.note },
  recruitName: {
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 32,
    color: colors.ink,
  },
  recruitSide: { flex: 1, minWidth: 0 },
  recruitText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.ink },
  shareBtn: {
    marginTop: 10,
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 11,
    borderRadius: 26,
    borderWidth: 2.5,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    overflow: 'hidden',
  },
  shareEdge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 5, backgroundColor: colors.border },
  shareBtnText: { flexShrink: 1, fontFamily: fonts.black, fontSize: 15, lineHeight: 19, color: colors.ink, textAlign: 'center' },
  offscreen: { position: 'absolute', left: -9999, top: 0 },
  checkRow: { marginTop: 22, alignItems: 'center', gap: 4 },
  checkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.ink,
    borderBottomWidth: 4,
    backgroundColor: colors.paper,
  },
  checkText: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  lastChecked: { fontFamily: fonts.bold, fontSize: 12, color: colors.ink },
});
