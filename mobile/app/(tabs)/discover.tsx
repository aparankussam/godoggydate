import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  AppState,
  Pressable,
  SafeAreaView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, fonts } from '../../constants/theme';
import SwipeCard, { type SwipeCardRef } from '../../components/SwipeCard';
import Landing from '../../components/discover/Landing';
import BrandLogo from '../../components/BrandLogo';
import RadiusChips from '../../components/discover/RadiusChips';
import {
  PawIcon,
  PrimaryButton,
  SkyBackground,
  StickerDog,
  StickerHeader,
  Tape,
} from '../../components/sticker';
import MatchModal, { type MatchReveal } from '../../components/MatchModal';
import TodayPanel from '../../components/TodayPanel';
import DiscoverDetailsSheet from '../../components/DiscoverDetailsSheet';
import {
  fetchDiscoverFeed,
  refreshDiscoverDog,
  DEFAULT_DISCOVER_RADIUS_MILES,
  loadDiscoverRadius,
  loadAccountRadius,
  saveDiscoverRadius,
  type DiscoverDog,
} from '../../lib/discover';
import { onLiked, onPassesReset, recordSwipe, undoPass } from '../../lib/matching';
import { buildMatchReveal } from '../../lib/matchReveal';
import { restoreToTop } from '../../lib/discoverRank';
import { openReportSheet } from '../../lib/reports';
import { maybeAskForPushPermission } from '../../lib/push';
import { trackEvent } from '../../lib/analytics';
import { useSession } from '../../lib/session';
import { requestApproxLocation, type LocationStatus } from '../../lib/location';
import { isPubliclyDiscoverable } from '../../../shared/profile';
import * as Haptics from 'expo-haptics';
import Chevron from '../../components/Chevron';

/**
 * Minimum gap between automatic deck refreshes (the tab regaining focus, the
 * app returning to the foreground). Every refresh re-reads the whole dogs
 * collection plus the viewer's swipes and blocks, so flicking between tabs
 * must not re-run it each time. "Check again" ignores the gap.
 */
const AUTO_REFRESH_MIN_GAP_MS = 60_000;
const UNDO_OFFER_MS = 6000;
/** Whose Discover went past the landing screen in this app session. */
let sniffingUid: string | null = null;

/** The last pass, while it can still be taken back. */
interface UndoOffer {
  dog: DiscoverDog;
  /** Resolves false when the pass never saved, so there is nothing to delete. */
  saved: Promise<boolean>;
  /** The dog was one past the radius, from Today's drop. */
  far: boolean;
  /** Skipped on the landing screen, so Undo stays there. */
  fromDrop: boolean;
}

/** A swiped dog to put back: into the farther list, the deck, or both. */
interface Restore {
  dog: DiscoverDog;
  far: boolean;
  toDeck: boolean;
}

function withFarther(list: DiscoverDog[], dog: DiscoverDog): DiscoverDog[] {
  return [...list.filter((d) => d.id !== dog.id), dog].sort((a, b) => (a.distanceMiles ?? 0) - (b.distanceMiles ?? 0));
}

/**
 * How a deck load was started:
 * - initial: first load for this account; shows the full-screen spinner.
 * - manual:  the "Check again" button; shows "Checking…" on the button.
 * - silent:  something the deck depends on changed (coords landed, profile
 *            completed); swaps the deck in place.
 * - auto:    focus or foreground; silent, and skipped inside the minimum gap.
 */
type DeckLoadMode = 'initial' | 'manual' | 'silent' | 'auto';

function swipeErrorMessage(action: 'like' | 'pass', name: string): string {
  // The deck has already moved on, so the message says what happens next: no
  // decision was saved, so the dog comes back on a later refresh.
  return action === 'like'
    ? `That like for ${name} didn’t save — check your connection. ${name} will come back round so you can try again.`
    : `That skip didn’t save — check your connection. ${name} may come back round.`;
}

export default function DiscoverTab() {
  const { user, profile, profileComplete, saveProfile, loading: sessionLoading } = useSession();
  const [deck, setDeck] = useState<DiscoverDog[]>([]);
  const [radiusApplied, setRadiusApplied] = useState(false);
  // What the deck on screen was loaded with: a newer choice may not have landed yet.
  const [loadedRadius, setLoadedRadius] = useState(DEFAULT_DISCOVER_RADIUS_MILES);
  const [seenCount, setSeenCount] = useState(0);
  const [radiusMiles, setRadiusMiles] = useState(DEFAULT_DISCOVER_RADIUS_MILES);
  const [fartherDogs, setFartherDogs] = useState<DiscoverDog[]>([]);
  // The first load failed, so there is nothing true to say about who is nearby.
  const [failed, setFailed] = useState(false);
  // Past the landing screen: the deck was opened and cards remain.
  const [sniffing, setSniffing] = useState(false);
  const [showRadius, setShowRadius] = useState(false);
  const radiusRef = useRef(radiusMiles);
  radiusRef.current = radiusMiles;
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  // The count of this session's WOOFs is no longer shown (no invented counts on
  // the card), but resetting it on a manual re-check stays as it was.
  const [, setLikeCount] = useState(0);
  const [detailDog, setDetailDog] = useState<DiscoverDog | null>(null);
  const [matchedDog, setMatchedDog] = useState<DiscoverDog | null>(null);
  const [matchedMatchId, setMatchedMatchId] = useState<string | null>(null);
  const [matchReveal, setMatchReveal] = useState<MatchReveal | null>(null);
  const [, setLocationStatus] = useState<LocationStatus | 'unknown'>('unknown');
  const [swipeError, setSwipeError] = useState<string | null>(null);
  // null until a deck has loaded: the count isn't known before that.
  const [skippedIds, setSkippedIds] = useState<string[] | null>(null);
  const [undoOffer, setUndoOffer] = useState<UndoOffer | null>(null);
  const [undoing, setUndoing] = useState<UndoOffer | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A dog undone while load number `seq` was running: that load may have read the old pass.
  const restoredRef = useRef<(Restore & { seq: number }) | null>(null);
  const locationRequestedRef = useRef(false);
  const topCardRef = useRef<SwipeCardRef>(null);
  const swipedRef = useRef(new Set<string>());

  // Latest values for callbacks that outlive a render (swipe saves, AppState).
  const deckRef = useRef<DiscoverDog[]>(deck);
  deckRef.current = deck;
  const fartherRef = useRef<DiscoverDog[]>(fartherDogs);
  fartherRef.current = fartherDogs;
  const indexRef = useRef(index);
  indexRef.current = index;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const detailOpenRef = useRef(false);
  detailOpenRef.current = detailDog !== null;

  // Deck-load bookkeeping.
  const loadedUidRef = useRef<string | null>(null);
  const lastFetchStartedRef = useRef(0);
  const fetchInFlightRef = useRef(false);
  const fetchSeqRef = useRef(0);
  const isFocusedRef = useRef(false);
  const swipeErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const likeScale = useSharedValue(1);
  const passScale = useSharedValue(1);

  const uid = user?.uid ?? null;
  const uidRef = useRef(uid);
  uidRef.current = uid;

  useEffect(() => { setSniffing(!!uid && sniffingUid === uid); }, [uid]);
  const goSniffing = useCallback((on: boolean) => {
    sniffingUid = on ? uidRef.current : null;
    setSniffing(on);
  }, []);

  // Only while Discover is on screen: the tab stays mounted, so finishing the
  // Pupfile used to pop the system prompt over the Pupfile tab with no context.
  const [onScreen, setOnScreen] = useState(false);
  useFocusEffect(useCallback(() => {
    setOnScreen(true);
    return () => setOnScreen(false);
  }, []));

  // Ask for approximate location once per session if the dog profile has none stored.
  // Persists rounded coords to the user's own dog doc; respects denial silently.
  useEffect(() => {
    if (!user || !profileComplete || !profile || !onScreen) return;
    if (locationRequestedRef.current) return;
    const alreadyHasCoords =
      typeof profile.lat === 'number' && typeof profile.lng === 'number';
    if (alreadyHasCoords) {
      setLocationStatus('granted');
      return;
    }
    locationRequestedRef.current = true;
    requestApproxLocation()
      .then(async (result) => {
        setLocationStatus(result.status);
        if (result.status === 'granted' && result.coords) {
          try {
            await saveProfile({
              ...profile,
              lat: result.coords.lat,
              lng: result.coords.lng,
            });
          } catch (error) {
            console.warn('Failed to persist approximate location', error);
          }
        }
      })
      .catch(() => {
        setLocationStatus('unavailable');
      });
  }, [onScreen, profile, profileComplete, saveProfile, user]);

  const loadDeck = useCallback(
    async (mode: DeckLoadMode) => {
      if (!uid) return;
      if (mode === 'auto') {
        // Only refresh a deck that has already loaded once for this account,
        // never on top of a load in flight, never inside the minimum gap, and
        // never while the details sheet is open (its "Woof!" acts on the top
        // card, which a refresh could swap out underneath it).
        if (loadedUidRef.current !== uid) return;
        if (fetchInFlightRef.current) return;
        if (Date.now() - lastFetchStartedRef.current < AUTO_REFRESH_MIN_GAP_MS) return;
        if (detailOpenRef.current) return;
      }

      const seq = ++fetchSeqRef.current;
      fetchInFlightRef.current = true;
      lastFetchStartedRef.current = Date.now();
      loadedUidRef.current = uid;
      if (mode === 'initial') setLoading(true);
      if (mode === 'manual') setChecking(true);

      try {
        const miles = radiusRef.current;
        const result = await fetchDiscoverFeed(uid, { radiusMiles: miles });
        if (seq !== fetchSeqRef.current) return;
        setLoadedRadius(miles);
        setSeenCount(result.seenCount);
        const restored = restoredRef.current?.seq === seq ? restoredRef.current : null;
        const toDeck = restored?.toDeck ? restored.dog : null;
        setDeck(toDeck ? restoreToTop(result.dogs, 0, toDeck).deck : result.dogs);
        setFartherDogs(restored?.far ? withFarther(result.fartherDogs, restored.dog) : result.fartherDogs);
        // No cards left: the landing screen stays until the deck is opened again.
        if (!toDeck && result.dogs.length === 0) goSniffing(false);
        setSkippedIds(result.skippedIds.filter((id) => id !== restored?.dog.id));
        setRadiusApplied(result.radiusApplied);
        setFailed(false);
        setIndex(0);
        if (mode === 'manual') setLikeCount(0);
      } catch (error) {
        console.warn('Failed to load the Discover deck', error);
        if (seq === fetchSeqRef.current && deckRef.current.length === 0) setFailed(true);
      } finally {
        if (seq === fetchSeqRef.current) {
          fetchInFlightRef.current = false;
          setLoading(false);
          setChecking(false);
        }
      }
    },
    [goSniffing, uid],
  );

  const loadDeckRef = useRef(loadDeck);
  loadDeckRef.current = loadDeck;

  // One radius per account; this phone's copy until (or unless) it can be read.
  const radiusChosenRef = useRef(false);
  useEffect(() => {
    // A choice belongs to the account that made it, not the next one on this phone.
    radiusChosenRef.current = false;
    let active = true;
    const apply = (miles: number | null) => {
      if (!active || !miles || radiusChosenRef.current || miles === radiusRef.current) return;
      radiusRef.current = miles;
      setRadiusMiles(miles);
      void loadDeckRef.current('manual');
    };
    void loadDiscoverRadius()
      .then(apply)
      .then(() => (uid ? loadAccountRadius(uid) : null))
      .then(apply);
    return () => { active = false; };
  }, [uid]);

  function changeRadius(miles: number) {
    if (miles === radiusRef.current) return;
    radiusChosenRef.current = true;
    radiusRef.current = miles;
    setRadiusMiles(miles);
    saveDiscoverRadius(uidRef.current ?? undefined, miles);
    trackEvent('discover_radius_changed', { miles });
    void loadDeckRef.current('manual');
  }

  // First load for this account, then a silent reload whenever something the
  // deck depends on changes: stored coords landing (so the radius filter
  // engages) or the profile becoming complete.
  useEffect(() => {
    if (!uid) {
      fetchSeqRef.current += 1;
      fetchInFlightRef.current = false;
      loadedUidRef.current = null;
      setDeck([]);
      setFartherDogs([]);
      setRadiusApplied(false);
      setSkippedIds(null);
      setIndex(0);
      setLoading(false);
      return;
    }
    void loadDeck(loadedUidRef.current === uid ? 'silent' : 'initial');
  }, [uid, loadDeck, profile?.lat, profile?.lng, profileComplete]);

  // Refresh when the tab regains focus, as web does on visibilitychange/focus.
  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      void loadDeckRef.current('auto');
      return () => {
        isFocusedRef.current = false;
      };
    }, []),
  );

  // …and when the app comes back to the foreground with this tab showing.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isFocusedRef.current) {
        void loadDeckRef.current('auto');
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => () => {
    if (swipeErrorTimerRef.current) clearTimeout(swipeErrorTimerRef.current);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
  }, []);

  const clearUndoOffer = useCallback(() => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoOffer(null);
  }, []);

  // An offer never outlives its account.
  useEffect(() => clearUndoOffer, [uid, clearUndoOffer]);

  // "Sniff again" brought skipped dogs back.
  useEffect(
    () =>
      onPassesReset(() => {
        clearUndoOffer();
        setSkippedIds([]);
        void loadDeckRef.current('silent');
      }),
    [clearUndoOffer],
  );

  const showSwipeError = useCallback((message: string) => {
    if (swipeErrorTimerRef.current) clearTimeout(swipeErrorTimerRef.current);
    setSwipeError(message);
    swipeErrorTimerRef.current = setTimeout(() => setSwipeError(null), 4500);
  }, []);

  const forgetSkip = useCallback((dogId: string) => {
    setSkippedIds((ids) => ids && ids.filter((id) => id !== dogId));
  }, []);

  // After a block, the dog leaves the deck at once (getBlockedUserIds keeps it
  // out of every later load). No pass is recorded; the block is the decision.
  const dropDog = useCallback((dogId: string) => {
    setFartherDogs((prev) => prev.filter((dog) => dog.id !== dogId));
    const position = deckRef.current.findIndex((dog) => dog.id === dogId);
    if (position === -1) return;
    if (position >= indexRef.current && deckRef.current.length - indexRef.current <= 1) goSniffing(false);
    setDetailDog((current) => (current?.id === dogId ? null : current));
    setDeck((prev) => prev.filter((dog) => dog.id !== dogId));
    if (position < indexRef.current) setIndex((i) => Math.max(0, i - 1));
  }, [goSniffing]);

  // A dog Woofed on its card must not come up again: a pass would overwrite the like.
  // Only cards still ahead: the one just swiped here stays where it is.
  useEffect(
    () =>
      onLiked((dogId) => {
        swipedRef.current.add(dogId);
        forgetSkip(dogId);
        const ahead = deckRef.current.findIndex((dog) => dog.id === dogId) >= indexRef.current;
        if (ahead || fartherRef.current.some((dog) => dog.id === dogId)) dropDog(dogId);
      }),
    [dropDog, forgetSkip],
  );

  // Puts a swiped dog back (Undo, or a write that failed).
  const bringBack = useCallback((restore: Restore) => {
    if (fetchInFlightRef.current) restoredRef.current = { seq: fetchSeqRef.current, ...restore };
    if (restore.far) setFartherDogs((prev) => withFarther(prev, restore.dog));
    if (restore.toDeck) {
      const restored = restoreToTop(deckRef.current, indexRef.current, restore.dog);
      setDeck(restored.deck);
      setIndex(restored.index);
    }
  }, []);

  // Advance first, then save — as web/components/SwipeStack.tsx does. The card
  // has already flown off screen by the time this runs, so waiting on the
  // write left the deck stuck on an invisible card whenever the save failed.
  const handleSwipe = useCallback(
    (dog: DiscoverDog, action: 'like' | 'pass', fromDrop = false) => {
      if (!uid) return;
      swipedRef.current.add(dog.id);
      const far = fartherRef.current.some((d) => d.id === dog.id);
      if (far) setFartherDogs((prev) => prev.filter((d) => d.id !== dog.id));

      // Only advance if this dog is still the top card (a block, a refresh or an
      // Undo may already have moved the deck on). Otherwise take it out, so its
      // flown-off card can't come up again.
      if (deckRef.current[indexRef.current]?.id === dog.id) setIndex((prev) => prev + 1);
      else if (fromDrop && deckRef.current.some((d) => d.id === dog.id)) {
        // Swiped on the drop from further down the deck: file it with the swiped cards, so it still counts as seen.
        const moved = restoreToTop(deckRef.current, indexRef.current, dog);
        setDeck(moved.deck);
        setIndex(moved.index + 1);
      } else if (!far) dropDog(dog.id);
      if (deckRef.current.length - indexRef.current <= 1) goSniffing(false);
      trackEvent('swipe_action', {
        action,
        dog_id: dog.id,
        compatibility_score: dog.compat.score,
      });

      const saving = recordSwipe({
        currentUserId: uid,
        currentDogId: uid,
        targetUserId: dog.ownerId,
        targetDogId: dog.id,
        action,
      });

      // Only the latest swipe can be undone, and only if it was a pass.
      clearUndoOffer();
      if (action === 'pass') {
        const offer: UndoOffer = { dog, far, fromDrop, saved: saving.then(() => true, () => false) };
        // The skipped count is of dogs in range, as a reload counts them.
        if (!far) setSkippedIds((ids) => ids && [...ids.filter((id) => id !== dog.id), dog.id]);
        setUndoOffer(offer);
        undoTimerRef.current = setTimeout(() => setUndoOffer(null), UNDO_OFFER_MS);
        AccessibilityInfo.announceForAccessibility(`Skipped ${dog.name}. Undo available.`);
      }

      void (async () => {
        let result: Awaited<ReturnType<typeof recordSwipe>>;
        try {
          result = await saving;
        } catch (error) {
          console.warn('Failed to record swipe', error);
          if (action === 'pass') forgetSkip(dog.id);
          showSwipeError(swipeErrorMessage(action, dog.name));
          // On the drop the dog comes straight back; the deck deals it again on a later refresh.
          if ((fromDrop || far) && uidRef.current === uid) {
            setUndoOffer((current) => (current?.dog.id === dog.id ? null : current));
            bringBack({ dog, far, toDeck: !far });
          }
          return;
        }

        if (action !== 'like') return;
        setLikeCount((n) => n + 1);
        if (!result.isMatch || !result.matchId) return;

        // Re-read the other dog before showing the pop-up, so a vaccination
        // answer changed since the deck loaded can't be shown stale.
        const fresh = await refreshDiscoverDog(uid, profileRef.current, dog);
        trackEvent('match_created', {
          match_id: result.matchId,
          dog_id: fresh.id,
          compatibility_score: fresh.compat.score,
        });
        const reveal = await buildMatchReveal(uid, profileRef.current, fresh.id, fresh.name);
        setMatchReveal(reveal);
        setMatchedDog(fresh);
        setMatchedMatchId(result.matchId);
        void Haptics.notificationAsync(
          fresh.compat.quality === 'blocked'
            ? Haptics.NotificationFeedbackType.Warning
            : Haptics.NotificationFeedbackType.Success,
        );
      })();
    },
    [bringBack, clearUndoOffer, dropDog, forgetSkip, goSniffing, showSwipeError, uid],
  );

  async function handleUndo() {
    const offer = undoOffer;
    if (!uid || !offer || undoing === offer) return;
    // Hold the offer on screen until the delete answers; a newer swipe still replaces it.
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoing(offer);
    const dismiss = () => setUndoOffer((current) => (current === offer ? null : current));

    // The delete has to follow the write: the rules refuse to delete a pass that isn't there yet.
    const saved = await offer.saved;
    if (saved) {
      try {
        await undoPass(uid, offer.dog.id);
      } catch (error) {
        console.warn('Failed to undo a pass', error);
        const message = `Couldn’t undo that skip — check your connection. ${offer.dog.name} is still skipped.`;
        dismiss();
        showSwipeError(message);
        AccessibilityInfo.announceForAccessibility(message);
        return;
      }
    }
    if (uidRef.current !== uid) return;

    dismiss();
    forgetSkip(offer.dog.id);
    bringBack({ dog: offer.dog, far: offer.far, toDeck: !(offer.far && offer.fromDrop) });
    if (!offer.fromDrop) goSniffing(true);
    AccessibilityInfo.announceForAccessibility(`${offer.dog.name} is back.`);
  }

  const handleReport = useCallback(
    (dog: DiscoverDog) => {
      if (!uid) return;
      openReportSheet(
        { reporterId: uid, targetUserId: dog.ownerId, source: 'profile' },
        { name: dog.name, onBlocked: () => dropDog(dog.id) },
      );
    },
    [dropDog, uid],
  );

  function bounce(sv: { value: number }) {
    // A quick squash, then a settle back to exactly 1. The old three-spring
    // chain (0.84 -> 1.08 -> 1) could stall part-way on react-native-web and
    // leave the button shrunken; a timed squash always hands over.
    sv.value = withSequence(
      withTiming(0.88, { duration: 90 }),
      withSpring(1, { damping: 12, stiffness: 260 }),
    );
  }

  function handlePassPress() {
    bounce(passScale);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    topCardRef.current?.triggerSwipe('pass');
  }

  function handleLikePress() {
    bounce(likeScale);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    topCardRef.current?.triggerSwipe('like');
  }

  // From the landing screen to the cards; a dog opened from the drop goes on top.
  function startSniffing(first?: DiscoverDog) {
    if (first) {
      const next = restoreToTop(deckRef.current, indexRef.current, first);
      setDeck(next.deck);
      setIndex(next.index);
    }
    goSniffing(true);
  }

  function handleCheckAgain() {
    if (checking) return;
    void loadDeck('manual');
  }

  async function handleInviteFriends() {
    try {
      const name = profile?.name?.trim() || 'your dog';
      await Share.share({ message: `${name} is on GoDoggyDate, playdates for dogs nearby. Come find us: https://godoggydate.com` });
    } catch {
      // User likely cancelled the share sheet.
    }
  }

  function closeMatch() {
    const askedFor = matchedDog?.name;
    setMatchedDog(null);
    setMatchedMatchId(null);
    setMatchReveal(null);
    // A first match is the natural moment to ask about notifications: there's
    // now someone to hear back from. Asked after the pop-up closes, and only
    // while iOS's one-time prompt is still unused (the helper checks).
    if (uid && askedFor) {
      setTimeout(() => {
        void maybeAskForPushPermission(uid, {
          title: `Want to know when ${askedFor} replies?`,
        });
      }, 600);
    }
  }

  function handleOpenMatchedChat() {
    if (!matchedDog || !matchedMatchId) return;
    const params = { matchId: matchedMatchId, name: matchedDog.name };
    closeMatch();
    router.push({ pathname: '/chat/[matchId]', params });
  }

  function openProfileTab() {
    router.push('/(tabs)/profile');
  }

  const likeButtonStyle = useAnimatedStyle(() => ({ transform: [{ scale: likeScale.value }] }));
  const passButtonStyle = useAnimatedStyle(() => ({ transform: [{ scale: passScale.value }] }));

  // Check session resolution BEFORE the sign-in/profile gates. Firebase auth
  // reports `user: null` and `profile: null` until it finishes restoring a
  // previous session on launch, so a returning signed-in user briefly saw
  // "Sign in to discover pups" then "Finish your profile first" flash before
  // their real deck loaded — the app appeared to forget them on every launch.
  if (sessionLoading) {
    return (
      <DiscoverGate>
        <ActivityIndicator color={colors.ink} size="large" />
      </DiscoverGate>
    );
  }

  if (!user) {
    return (
      <DiscoverGate
        title="Sign in to meet dogs near you"
        body="Start from the welcome screen to see dogs nearby who might play like yours."
        action={
          <PrimaryButton
            label="Go to the welcome screen"
            onPress={() => router.replace('/welcome')}
            icon={<PawIcon size={22} />}
          />
        }
      />
    );
  }

  if (profile?.memorialSince) {
    return (
      <DiscoverGate
        title={`In loving memory of ${profile.name}`}
        body={`${profile.name} is out of Discover. Their Pupfile, photos and letters are still here whenever you want them.`}
        action={<PrimaryButton label={`Open ${profile.name}'s Pupfile`} onPress={() => router.push('/(tabs)/profile')} icon={<PawIcon size={22} />} />}
      />
    );
  }

  if (!profileComplete) {
    return (
      <DiscoverGate
        title="Finish your dog’s profile first"
        body="Other dogs can only find yours, and you theirs, once the profile is complete."
        action={
          <PrimaryButton
            label="Finish the profile"
            onPress={() => router.push('/(tabs)/profile?edit=1')}
            icon={<PawIcon size={22} />}
          />
        }
      />
    );
  }

  if (loading) {
    return (
      <DiscoverGate title="Sniffing the neighborhood…">
        <ActivityIndicator color={colors.ink} size="large" />
      </DiscoverGate>
    );
  }

  const remaining = deck.length - index;
  const isDeckEmpty = remaining <= 0;
  const showCards = sniffing && !isDeckEmpty;
  const topDog = deck[index] ?? null;
  const peekDog = deck[index + 1] ?? null;

  return (
    <SafeAreaView style={styles.container}>
      <SkyBackground />
      <MatchModal
        dog={matchedDog}
        matchId={matchedMatchId}
        viewer={profile}
        reveal={matchReveal}
        onSayHi={handleOpenMatchedChat}
        onKeepSwiping={closeMatch}
      />

      {swipeError && (
        <View style={styles.swipeError} accessibilityLiveRegion="polite">
          <Text style={styles.swipeErrorText}>{swipeError}</Text>
        </View>
      )}

      {undoOffer && (
        <View style={[styles.undoBar, showCards ? styles.undoBarOverPhoto : styles.undoBarLow]}>
          <Text style={styles.undoText} numberOfLines={2}>Skipped {undoOffer.dog.name}</Text>
          <Pressable
            style={({ pressed }) => [styles.undoBtn, pressed && styles.pressed, undoing === undoOffer && styles.undoBusy]}
            onPress={handleUndo}
            disabled={undoing === undoOffer}
            accessibilityRole="button"
            accessibilityState={{ disabled: undoing === undoOffer, busy: undoing === undoOffer }}
          >
            <Text style={styles.undoBtnText}>Undo</Text>
          </Pressable>
        </View>
      )}

      {!showCards && profile ? (
        <>
          <VisibilityNotice show={profileComplete && !isPubliclyDiscoverable(profile)} onPress={openProfileTab} />
          <Landing
            key={user.uid}
            uid={user.uid}
            profile={profile}
            dogs={deck.slice(index)}
            failed={failed}
            radiusApplied={radiusApplied}
            radiusMiles={radiusMiles}
            loadedRadius={loadedRadius}
            swiped={swipedRef.current}
            // Swiped dogs in range; a farther dog opened in the deck isn't one.
            seen={seenCount + deck.filter((d) => !radiusApplied || (d.distanceMiles !== undefined && d.distanceMiles <= loadedRadius)).length}
            fartherDogs={fartherDogs}
            onRadius={changeRadius}
            onSniff={startSniffing}
            onSwipe={(dog, action) => handleSwipe(dog, action, true)}
            skippedIds={skippedIds}
            checking={checking}
            onCheckAgain={handleCheckAgain}
            onInvite={handleInviteFriends}
          />
        </>
      ) : (
        <>
          {/* Discover is the home tab, so it carries the logo, as the empty state and the website do. */}
          <StickerHeader
            title="Who wants to play?"
            leading={<BrandLogo height={28} />}
            right={
              radiusApplied ? (
                <Pressable
                  onPress={() => setShowRadius((v) => !v)}
                  accessibilityRole="button"
                  accessibilityLabel={`Search radius ${radiusMiles} miles. Change`}
                  style={styles.radiusPill}
                >
                  <Text style={styles.radiusPillText}>{radiusMiles} mi <Chevron /></Text>
                </Pressable>
              ) : undefined
            }
            style={styles.header}
          />
          {showRadius && radiusApplied ? (
            <View style={styles.radiusRow}>
              <RadiusChips value={radiusMiles} onChange={(miles) => { setShowRadius(false); changeRadius(miles); }} />
            </View>
          ) : null}

          <VisibilityNotice show={!!profile && profileComplete && !isPubliclyDiscoverable(profile)} onPress={openProfileTab} />

          {/* Above a live deck only something already due earns space. */}
          <TodayPanel dogId={user.uid} />

          {/* Card stack area */}
          <View style={styles.stackArea}>
            <View style={styles.stack}>
              {peekDog && (
                <SwipeCard
                  key={peekDog.id}
                  dog={peekDog}
                  onSwipe={(action) => handleSwipe(peekDog, action)}
                  isTop={false}
                  stackIndex={1}
                />
              )}
              <SwipeCard
                ref={topCardRef}
                key={topDog!.id}
                dog={topDog!}
                onSwipe={(action) => handleSwipe(topDog!, action)}
                onReport={() => handleReport(topDog!)}
                isTop
                stackIndex={0}
              />
            </View>
          </View>

          {/* Tray: Skip | WOOF | Details */}
          <View style={styles.tray}>
            <View style={styles.trayRow}>
              <Animated.View style={passButtonStyle}>
                <Pressable
                  style={({ pressed }) => [styles.sideBtn, pressed && styles.pressed]}
                  onPress={handlePassPress}
                  accessibilityRole="button"
                  accessibilityLabel={`Skip ${topDog!.name}`}
                >
                  <View pointerEvents="none" style={styles.sideEdge} />
                  <MaterialCommunityIcons name="close" size={24} color={colors.ink} style={styles.sideIcon} />
                  <Text style={styles.sideText}>Skip</Text>
                </Pressable>
              </Animated.View>

              <Animated.View style={[styles.woofWrap, likeButtonStyle]}>
                <Pressable
                  style={({ pressed }) => [styles.woofBtn, pressed && styles.pressed]}
                  onPress={handleLikePress}
                  accessibilityRole="button"
                  accessibilityLabel={`WOOF at ${topDog!.name}`}
                >
                  <View pointerEvents="none" style={styles.woofEdge} />
                  <PawIcon size={27} />
                  <Text style={styles.woofText}>WOOF</Text>
                </Pressable>
              </Animated.View>

              <Pressable
                style={({ pressed }) => [styles.sideBtn, pressed && styles.pressed]}
                onPress={() => setDetailDog(topDog)}
                accessibilityRole="button"
                accessibilityLabel={`Details for ${topDog!.name}`}
              >
                <View pointerEvents="none" style={styles.sideEdge} />
                <MaterialCommunityIcons
                  name="card-account-details"
                  size={23}
                  color={colors.ink}
                  style={styles.sideIcon}
                />
                <Text style={styles.sideText}>Details</Text>
              </Pressable>
            </View>
            <Text style={styles.helper}>It’s a match when you both say WOOF. Then propose a playdate.</Text>
          </View>
        </>
      )}

      <DiscoverDetailsSheet
        dog={detailDog}
        onClose={() => setDetailDog(null)}
        onLike={() => {
          const dog = detailDog;
          setDetailDog(null);
          // The sheet only opens for the top card, and auto-refresh waits
          // while it's open — but only ever like the dog the sheet showed.
          if (dog && topDog?.id === dog.id) topCardRef.current?.triggerSwipe('like');
        }}
        onPass={() => {
          const dog = detailDog;
          setDetailDog(null);
          if (dog && topDog?.id === dog.id) topCardRef.current?.triggerSwipe('pass');
        }}
        onReport={detailDog ? () => handleReport(detailDog) : undefined}
      />
    </SafeAreaView>
  );
}

/** Sky page with the paw coin, one Chewy line, a plain sentence and (optionally) one pink action. */
function DiscoverGate({
  title,
  body,
  action,
  children,
}: {
  title?: string;
  body?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <SafeAreaView style={styles.container}>
      <SkyBackground />
      <View style={styles.gate}>
        {title ? (
          <View style={styles.gateCard}>
            <Tape width={84} height={22} angle={-4} style={{ top: -9, left: 28 }} />
            <StickerDog size={84} style={styles.gateDog} />
            <Text style={styles.gateTitle} accessibilityRole="header">
              {title}
            </Text>
            {body ? <Text style={styles.gateBody}>{body}</Text> : null}
            {children ? <View style={styles.gateSpinner}>{children}</View> : null}
          </View>
        ) : (
          children
        )}
        {action ? <View style={styles.gateAction}>{action}</View> : null}
      </View>
    </SafeAreaView>
  );
}

/** Shown when the profile is complete but has no public place, so nobody can find it. */
function VisibilityNotice({ show, onPress }: { show: boolean; onPress: () => void }) {
  if (!show) return null;
  return (
    <Pressable style={styles.notice} onPress={onPress} accessibilityRole="button">
      <Text style={styles.noticeText}>
        Other dogs can’t see you yet. Add a city or allow location to be discoverable.
      </Text>
      <View style={styles.noticeCta}>
        <Text style={styles.noticeCtaText}>Edit profile</Text>
        <MaterialCommunityIcons name="chevron-right" size={14} color={colors.ink} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  header: { paddingTop: 6 },
  radiusPill: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper, justifyContent: 'center' },
  radiusPillText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
  radiusRow: { paddingHorizontal: 16, paddingBottom: 6 },

  gate: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, gap: 22 },
  gateCard: {
    alignItems: 'center',
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 24,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 0,
    elevation: 4,
  },
  gateDog: { marginBottom: 8 },
  gateTitle: {
    fontFamily: fonts.display,
    fontSize: 28,
    lineHeight: 32,
    color: colors.ink,
    textAlign: 'center',
  },
  gateBody: {
    marginTop: 8,
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.brownMid,
    textAlign: 'center',
  },
  gateSpinner: { marginTop: 16 },
  gateAction: {},

  swipeError: {
    position: 'absolute',
    top: 54,
    left: 16,
    right: 16,
    zIndex: 20,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 0,
    elevation: 6,
  },
  swipeErrorText: {
    fontFamily: fonts.black,
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink,
    textAlign: 'center',
  },

  undoBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 18,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 6,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 0,
    elevation: 6,
  },
  undoBarLow: { bottom: 12 },
  // Over the top of the card's photo: lower down it hid the dog's details.
  undoBarOverPhoto: { top: 64 },
  undoText: { flex: 1, fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  undoBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.ink,
    backgroundColor: colors.note,
    justifyContent: 'center',
  },
  undoBusy: { opacity: 0.6 },
  undoBtnText: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },

  notice: {
    marginHorizontal: 14,
    marginTop: 4,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    borderLeftWidth: 6,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  noticeText: { flex: 1, fontFamily: fonts.bold, fontSize: 13, lineHeight: 17, color: colors.ink },
  noticeCta: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  noticeCtaText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink, textDecorationLine: 'underline' },

  stackArea: { flex: 1, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 12 },
  stack: { flex: 1 },

  tray: { paddingHorizontal: 14, paddingBottom: 6 },
  trayRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sideBtn: {
    width: 66,
    height: 54,
    borderRadius: 18,
    borderWidth: 2.5,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 5,
    overflow: 'hidden',
  },
  sideEdge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 5, backgroundColor: colors.border },
  sideIcon: { marginBottom: -1 },
  sideText: { fontFamily: fonts.black, fontSize: 12, lineHeight: 16, color: colors.ink },
  woofWrap: { flex: 1 },
  woofBtn: {
    height: 54,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: colors.ink,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingBottom: 6,
    overflow: 'hidden',
  },
  woofEdge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, backgroundColor: colors.primaryDark },
  woofText: { fontFamily: fonts.display, fontSize: 31, lineHeight: 36, letterSpacing: 1, color: colors.ink },
  pressed: { transform: [{ translateY: 1 }], opacity: 0.94 },
  helper: {
    marginTop: 6,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink,
  },

  emptyScroll: { paddingTop: 4, paddingBottom: 24 },
});
