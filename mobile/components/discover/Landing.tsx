// mobile/components/discover/Landing.tsx
// What Discover opens on, and what it shows when the cards run out: the logo, a
// due reminder, a greeting, Today's drop, one fresh bark and one toy.
// Mirrors web/components/discover/Landing.tsx.

import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { colors, fonts } from '../../constants/theme';
import type { SavedDogProfile } from '../../../shared/profile';
import { greeting, radiusText, usesKm, waitingLine } from '../../../shared/discoverLanding';
import { dropLeft, dropTotal, dropPackDays, dropState, nextDrop, rankDropDogs, type DropRecord } from '../../../shared/todaysDrop';
import { skippedBackMessage } from '../../../shared/skips';
import type { PackDay } from '../../../shared/packDay';
import type { CityPost } from '../../../shared/cityFeed';
import type { DiscoverDog } from '../../lib/discover';
import { deviceLocale, loadDropRecord, loadFreshBarks, saveDropRecord, takeFirstOpenToday } from '../../lib/discoverLanding';
import { listUpcomingPackDays } from '../../lib/packDay';
import { getBlockedUserIds } from '../../lib/blocks';
import { getHeroPhoto } from '../../lib/photos';
import { resolveHeroFocus, resolveHeroIndex } from '../../lib/coverPhoto';
import { resetPasses } from '../../lib/matching';
import { trackEvent } from '../../lib/analytics';
import { getPushPermissionState, maybeAskForPushPermission } from '../../lib/push';
import AnimatedLogo from '../AnimatedLogo';
import TodayPanel from '../TodayPanel';
import { CoverImage } from '../CoverPhotoEditor';
import { PawIcon, Tape } from '../sticker';
import { PaperButton, PinkButton } from '../pack/kit';
import DropStack, { useDropCardHeight, type DropItem } from './DropStack';
import JoinSheet from './JoinSheet';
import RadiusChips from './RadiusChips';
import { FreshBarks, NewToys } from './Strips';
import { joinLocalWaitlist, leaveLocalWaitlist, readWaitlistMemo } from './waitlist';

interface Props {
  uid: string;
  profile: SavedDogProfile;
  /** Dogs within the radius still to meet. */
  dogs: DiscoverDog[];
  /** Dogs just past the radius: the drop when nobody is within it. */
  fartherDogs: DiscoverDog[];
  /** The last load failed and there is nothing to show from before. */
  failed: boolean;
  radiusApplied: boolean;
  radiusMiles: number;
  /** The radius `dogs` were loaded with. */
  loadedRadius: number;
  /** Dogs in range already swiped. */
  seen: number;
  /** Ids swiped this session, on the drop or in the deck. */
  swiped: ReadonlySet<string>;
  onRadius: (miles: number) => void;
  /** Opens the cards, with `first` on top when given. */
  onSniff: (first?: DiscoverDog) => void;
  /** A WOOF or skip made on the drop. */
  onSwipe: (dog: DiscoverDog, action: 'like' | 'pass') => void;
  /** Skipped dogs in range; null until a deck has loaded. */
  skippedIds: string[] | null;
  checking: boolean;
  onCheckAgain: () => void;
  onInvite: () => void;
}

const LOGO_WIDTH = 168;

export default function Landing({
  uid, profile, dogs, fartherDogs, failed, radiusApplied, radiusMiles, loadedRadius, seen, swiped, onRadius, onSniff, onSwipe,
  skippedIds, checking, onCheckAgain, onInvite,
}: Props) {
  const km = usesKm(deviceLocale());
  const dogName = profile.name?.trim() || 'your dog';
  const city = profile.city?.trim() || '';
  const heroPhoto = getHeroPhoto(profile.photos, resolveHeroIndex(profile));
  const [showRadius, setShowRadius] = useState(false);
  const [skippedBusy, setSkippedBusy] = useState(false);
  const cardHeight = useDropCardHeight();

  // The logo plays on the first Discover open of the day, and not again.
  const [playLogo, setPlayLogo] = useState<boolean | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void takeFirstOpenToday().then(setPlayLogo);
  }, []);

  const [focused, setFocused] = useState(true);
  const [today, setToday] = useState(() => new Date().toDateString());
  const [barks, setBarks] = useState<{ open: CityPost[]; capped: boolean }>({ open: [], capped: false });
  // Pack Days and who is hidden from this member; null until both have been read.
  const [town, setTown] = useState<{ events: PackDay[]; blocked: Set<string> } | null>(null);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      let active = true;
      const refresh = () => {
        setToday(new Date().toDateString());
        void getBlockedUserIds(uid).then((blocked) => {
          if (city) {
            loadFreshBarks(city, blocked)
              .then((fresh) => { if (active) setBarks(fresh); })
              .catch(() => { /* the bark stays as it was */ });
          }
          listUpcomingPackDays()
            .then((events) => { if (active) setTown({ events, blocked }); })
            .catch(() => { if (active) setTown((prev) => ({ events: prev?.events ?? [], blocked })); });
        });
      };
      refresh();
      // Coming back from the background doesn't refocus the tab, and it may be a new day.
      const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') refresh(); });
      return () => { active = false; subscription.remove(); setFocused(false); };
    }, [uid, city]),
  );

  // What this phone remembers of the drop; undefined until it has been read.
  const [stored, setStored] = useState<DropRecord | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void loadDropRecord(uid).then((record) => { if (active) setStored(record); });
    return () => { active = false; };
  }, [uid]);

  // Farther dogs fill in only when nobody at all is within the radius, swiped or not.
  const outside = dogs.length === 0 && seen === 0;
  const available = outside ? fartherDogs : rankDropDogs(dogs);
  const events = town
    ? dropPackDays(town.events, { uid, city, state: profile.state?.trim() ?? '', smallDog: profile.size === 'S', blocked: town.blocked }, Date.now())
    : [];
  const dogIds = available.map((d) => d.id);
  const dayIds = events.map((e) => e.id);
  // What the member has used up: swiped here or in the deck, or joined.
  const acted = (stored?.ids ?? []).filter((id) => (id.startsWith('dog:')
    ? swiped.has(id.slice(4))
    : !!town?.events.some((e) => `day:${e.id}` === id && e.attendeeUids.includes(uid))));
  const record = stored === undefined || !town || failed ? null : nextDrop(stored, today, dogIds, dayIds, acted);
  useEffect(() => {
    if (!record || record === stored) return;
    setStored(record);
    void saveDropRecord(uid, record);
  }, [record, stored, uid]);

  const items = (record ? dropLeft(record, dogIds, dayIds) : []).flatMap((id): DropItem[] => {
    const dog = available.find((d) => `dog:${d.id}` === id);
    if (dog) return [{ kind: 'dog', dog, outside: outside ? `Outside your ${radiusText(loadedRadius, km)}` : null }];
    const event = events.find((e) => `day:${e.id}` === id);
    return event ? [{ kind: 'day', event }] : [];
  });
  const total = record ? dropTotal(record, dogIds, dayIds) : 0;
  const state = record
    ? dropState({ total, left: items.length, moreDogs: dogs.filter((d) => !record.ids.includes(`dog:${d.id}`)).length, seen })
    : null;

  const [joining, setJoining] = useState<PackDay | null>(null);

  function hideDay(event: PackDay) {
    if (!record) return;
    const next = { ...record, hidden: [...record.hidden, event.id] };
    setStored(next);
    void saveDropRecord(uid, next);
  }

  function joined(event: PackDay) {
    setJoining(null);
    setTown((prev) => prev && { ...prev, events: prev.events.map((e) => (e.id === event.id ? { ...e, attendeeUids: [...e.attendeeUids, uid] } : e)) });
  }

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

  const waiting = waitingLine(dogs.length, barks.open.length);
  const skipped = skippedIds?.length ?? 0;
  const secondChance = skipped > 0 ? (
    <PaperButton label={`Second chance · ${skipped} skipped`} onPress={handleSniffAgain} disabled={skippedBusy} />
  ) : null;

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.wrap}>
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

      <View style={styles.drop}>
        {failed ? (
          <View style={styles.end}>
            <Text style={styles.helper}>We couldn’t check for dogs. Check your connection and try again.</Text>
            <PaperButton label={checking ? 'Checking…' : 'Check again'} onPress={onCheckAgain} disabled={checking} />
          </View>
        ) : !record ? (
          <View style={[styles.loading, { height: cardHeight }]}><ActivityIndicator color={colors.ink} size="large" /></View>
        ) : state === 'card' ? (
          <DropStack
            items={items}
            total={total}
            km={km}
            onSwipe={onSwipe}
            onJoin={setJoining}
            onHideDay={hideDay}
            onDetails={(item) => (item.kind === 'dog' ? onSniff(item.dog) : router.push({ pathname: '/pack/[id]', params: { id: item.event.id } }))}
          />
        ) : state === 'finished' ? (
          <View style={styles.end}>
            <Text style={styles.endTitle} accessibilityRole="header">That’s today’s drop</Text>
            <PinkButton label="Keep sniffing" icon="paw" onPress={() => onSniff()} />
            {secondChance}
          </View>
        ) : state === 'sniffed' ? (
          <View style={styles.end}>
            <Text style={styles.endTitle} accessibilityRole="header">You sniffed the whole block</Text>
            {radiusApplied && <PinkButton label="Look farther" icon="compass" onPress={() => setShowRadius(true)} />}
            {secondChance}
          </View>
        ) : (
          <View style={styles.first}>
            <Pressable
              onPress={() => router.push('/(tabs)/profile')}
              accessibilityRole="button"
              accessibilityLabel={`First on the block. ${dogName}. What neighbors see when they land. Opens the Pupfile.`}
              style={[styles.own, { height: Math.max(220, cardHeight - 90) }]}
            >
              <View style={styles.ownPhoto}>
                {heroPhoto
                  ? <CoverImage uri={heroPhoto} focus={resolveHeroFocus(profile)} style={StyleSheet.absoluteFill} />
                  : <PawIcon size={64} />}
                <Text style={styles.ownSticker}>First on the block</Text>
              </View>
              <View style={styles.ownFoot}>
                <Text style={styles.ownName} numberOfLines={1}>{dogName}</Text>
                <Text style={styles.ownLine}>What neighbors see when they land</Text>
              </View>
            </Pressable>
            {waitlisted ? (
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
            ) : (
              <PinkButton label={waitlistBusy ? 'Adding you…' : 'Ping me when a pup lands'} icon="bell" onPress={handleJoinWaitlist} disabled={waitlistBusy} />
            )}
            {waitlistNote ? <Text style={styles.helper} accessibilityLiveRegion="polite">{waitlistNote}</Text> : null}
            <PaperButton label="Invite a dog friend" icon="export-variant" onPress={onInvite} />
            <PaperButton label="Host a Pack Day" icon="tree" onPress={() => router.push('/pack/new')} />
          </View>
        )}
      </View>

      {!failed && radiusApplied && (
        <>
          <Pressable onPress={() => setShowRadius((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showRadius }} style={styles.radiusLink}>
            <Text style={styles.textBtnText}>Within {radiusText(radiusMiles, km)}</Text>
          </Pressable>
          {showRadius && <RadiusChips value={radiusMiles} km={km} onChange={(miles) => { setShowRadius(false); onRadius(miles); }} />}
        </>
      )}

      <FreshBarks open={barks.open} capped={barks.capped} uid={uid} />
      <NewToys uid={uid} dogName={dogName} />

      <JoinSheet event={joining} onClose={() => setJoining(null)} onJoined={joined} />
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
  drop: { marginTop: 14 },
  loading: { alignItems: 'center', justifyContent: 'center' },
  end: { gap: 12, backgroundColor: colors.paper, borderRadius: 22, borderWidth: 2.5, borderColor: colors.ink, paddingHorizontal: 18, paddingVertical: 24 },
  endTitle: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: colors.ink, textAlign: 'center' },
  first: { gap: 12 },
  own: { backgroundColor: colors.paper, borderRadius: 22, borderWidth: 2.5, borderColor: colors.ink, overflow: 'hidden' },
  ownPhoto: { flex: 1, backgroundColor: colors.note, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  ownSticker: {
    position: 'absolute', top: 12, right: 12, fontFamily: fonts.black, fontSize: 13, color: colors.ink, backgroundColor: colors.paper,
    borderWidth: 2, borderColor: colors.ink, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden',
  },
  ownFoot: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10, borderTopWidth: 2, borderColor: colors.ink },
  ownName: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: colors.ink },
  ownLine: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.brownMid },
  radiusLink: { alignSelf: 'center', marginTop: 6, minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  helper: { textAlign: 'center', fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.ink },
  alerts: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 2, borderColor: '#27500A', backgroundColor: '#EAF3DE' },
  alertsText: { fontFamily: fonts.black, fontSize: 14, color: '#27500A' },
  busy: { opacity: 0.6 },
  textBtnText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink, textDecorationLine: 'underline' },
});
