'use client';
// web/app/app/page.tsx  — Discover tab
// Responsibilities:
//   • Guest mode: unauthenticated visitors browse seed dogs freely
//   • Profile gate: incomplete profile → DogProfileForm overlay
//   • Swipe feed: SwipeStack + MatchModal celebration
// Matches, messages, and profile each live in their own /app/* sub-routes.

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  signOutUser,
  getUserDogProfile, saveUserDogProfile,
  toFullProfile, onAuthStateChanged,
  isProfileComplete,
} from '../../lib/auth';
import { doc, getDoc } from 'firebase/firestore';
import { getFirebase } from '../../shared/utils/firebase';
import { calculateCompatibility } from '../../../shared/utils/matchingEngine';
import type { User, SavedDogProfile } from '../../lib/auth';
import type { DogProfile } from '../../../shared/types';
import DogProfileForm from '../../components/DogProfileForm';
import SwipeStack from '../../components/SwipeStack';
import { dismissPassUndo } from '../../lib/swipeActions';
import AuthModal from '../../components/AuthModal';
import MatchModal, { type MatchReveal } from '../../components/MatchModal';
import { buildMatchReveal } from '../../lib/matchReveal';
import SkeletonCard from '../../components/SkeletonCard';
import { trackEvent, trackFirstTime } from '../../lib/analytics';
import {
  loadDiscoverDeck,
  buildDemoGalleryDogs,
  discoverCacheAgeMs,
  resetDiscoverCache,
  hasSwiped,
  skippedInRange,
  blockedSinceLoad,
  seeSkippedDogsAgain,
  DEFAULT_DISCOVER_RADIUS_MILES,
  loadLocalRadius,
  loadAccountRadius,
  saveRadius,
  DISCOVER_CACHE_TTL_MS,
  DISCOVER_RADIUS_OPTIONS,
  type DiscoverDeck,
  type DiscoverFeedDog,
} from '../../lib/discover';
import Landing from '../../components/discover/Landing';
import { isSniffing, rememberSniffing } from '../../lib/discoverLanding';
import { computeDogtype, type Dogtype } from '../../../shared/dogtype';
import DogtypeReveal from '../../components/DogtypeReveal';
import { getHeroFocus, getHeroPhoto, resolveHeroIndex } from '../../lib/photos';
import { absoluteUrl } from '../../lib/site';
import { enablePushNotifications, isPushConfigured } from '../../lib/push';
import { joinLocalWaitlist, leaveLocalWaitlist, readWaitlistMemo } from '../../lib/waitlist';
import DemoGalleryGrid from '../../components/DemoGalleryGrid';
import { requestApproxLocation } from '../../lib/location';
import ProfileLoadError from '../../components/ProfileLoadError';
import { isPubliclyDiscoverable } from '../../../shared/profile';
import DogTradingCard from '../../components/DogTradingCard';
import { PawIcon, Tape } from '../../components/DiscoverBits';
import TodayPanel from '../../components/TodayPanel';
import { shareOrDownloadCard } from '../../lib/shareCard';
import { toDogSlug } from '../../lib/dogSlug';
import { takePendingPackDay } from '../../lib/packDayPending';
import BrandLogo from '../../components/BrandLogo';

// ── Seed feed ─────────────────────────────────────────────────────────────────
type FeedDog = DiscoverFeedDog;

// Every dog in the deck lands in exactly one bucket, so the line can only ever
// under-describe the deck — never claim a proximity it didn't measure.
function describeDensity(deck: DiscoverDeck | null, dogs: FeedDog[]): string {
  if (!deck) return '';
  // A dog opened from the drop can be outside the radius: it isn't counted as within it.
  const near = dogs.filter((d) => d.locality === 'near' && (!deck.radiusMiles || d.distanceMiles <= deck.radiusMiles));
  const withinFive = near.filter((d) => d.distanceMiles <= 5).length;
  const parts: string[] = [];
  if (withinFive > 0) parts.push(`${withinFive} within 5 mi`);
  if (deck.radiusMiles && near.length > withinFive) parts.push(`${near.length} within ${deck.radiusMiles} mi`);
  // A dog we can't measure isn't "nearby": say the only thing we know, the place.
  const sameCity = dogs.filter((d) => d.locality === 'city').length;
  const sameState = dogs.filter((d) => d.locality === 'state').length;
  if (sameCity > 0) parts.push(`${sameCity} in ${deck.viewerCity ?? 'your city'}`);
  if (sameState > 0) parts.push(`${sameState} elsewhere in ${deck.viewerState ?? 'your state'}`);
  return parts.join(' · ');
}

export default function AppPage() {
  const router = useRouter();

  // ── Auth + profile ────────────────────────────────────────────────────────
  const [authUser,        setAuthUser]        = useState<User | null>(null);
  const [authLoading,     setAuthLoading]     = useState(true);
  const [userDog,         setUserDog]         = useState<DogProfile | null>(null);
  const [savedProfile,    setSavedProfile]    = useState<SavedDogProfile | null>(null);
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [profileSaving,   setProfileSaving]   = useState(false);
  const [showAuthModal,   setShowAuthModal]   = useState(false);
  const [sharingRecruitCard, setSharingRecruitCard] = useState(false);
  const recruitCardRef = useRef<HTMLDivElement>(null);

  // ── Swipe / match ─────────────────────────────────────────────────────────
  const [matchedDog,       setMatchedDog]       = useState<FeedDog | null>(null);
  const [matchReveal,      setMatchReveal]      = useState<MatchReveal | null>(null);
  const [activeMatchId,    setActiveMatchId]    = useState<string | null>(null);
  const [feedDepleted,     setFeedDepleted]     = useState(false);
  const [feedLoading,      setFeedLoading]      = useState(false);
  // The last non-background query failed (offline etc.) — the empty state says
  // so instead of claiming the neighborhood is quiet.
  const [feedError,        setFeedError]        = useState(false);
  const [activeFeed,       setActiveFeed]       = useState<FeedDog[]>([]);
  // The deck's counts (how many dogs are in range, how many already seen, ...). Null
  // until the FIRST query finishes: until then the page shows the skeleton, never a
  // density line or an empty state computed from nothing.
  const [deck,             setDeck]             = useState<DiscoverDeck | null>(null);
  const [lastCheckedAt,    setLastCheckedAt]    = useState<number | null>(null);
  const [radiusMiles,      setRadiusMiles]      = useState<number>(DEFAULT_DISCOVER_RADIUS_MILES);
  const [locationNote,     setLocationNote]     = useState<string | null>(null);
  const [locationBusy,     setLocationBusy]     = useState(false);
  // First-time onboarding payoff: the Dogtype reveal right after the first save.
  const [reveal,           setReveal]           = useState<{ dogtype: Dogtype; name: string; photo?: string; focus?: string } | null>(null);
  // Local waitlist ("tell me when neighbors join")
  const [waitlisted,       setWaitlisted]       = useState(false);
  const [waitlistBusy,     setWaitlistBusy]     = useState(false);
  const [waitlistNote,     setWaitlistNote]     = useState<string | null>(null);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [showDemoGallery,  setShowDemoGallery]  = useState(false);
  const [showRadius,       setShowRadius]       = useState(false);
  // Past the landing screen: the cards were opened and some remain.
  const [sniffing,         setSniffing]         = useState(false);
  // Bumped to restart the stack at the first card after an undone pass.
  const [deckEpoch,        setDeckEpoch]        = useState(0);
  const [skippedBusy,      setSkippedBusy]      = useState(false);
  const [skippedNote,      setSkippedNote]      = useState<string | null>(null);

  // ── Retention hook ────────────────────────────────────────────────────────
  const [showRetentionHook, setShowRetentionHook] = useState(false);
  const [hasHadFirstMatch,  setHasHadFirstMatch]  = useState(false);

  const backgroundRefreshRef = useRef(false);
  // Only the latest deck load may land: an older one would put dogs under a newer radius.
  const loadSeqRef = useRef(0);
  const activeFeedRef = useRef<FeedDog[]>([]);
  activeFeedRef.current = activeFeed;
  // Has a deck been built yet? After that, rebuilds are quiet (no skeleton).
  const deckBuiltRef = useRef(false);
  const radiusRef = useRef(radiusMiles);
  radiusRef.current = radiusMiles;

  // One radius per account; this browser's copy until (or unless) it can be read.
  const radiusChosenRef = useRef(false);
  useEffect(() => { setRadiusMiles(loadLocalRadius()); }, []);
  useEffect(() => {
    // A choice belongs to the account that made it, not the next one on this browser.
    radiusChosenRef.current = false;
    if (!authUser) return;
    let active = true;
    void loadAccountRadius(authUser.uid).then((miles) => {
      if (active && miles && !radiusChosenRef.current) setRadiusMiles(miles);
    });
    return () => { active = false; };
  }, [authUser]);

  // ── Auth observer ─────────────────────────────────────────────────────────
  useEffect(() => {
    const { auth } = getFirebase();
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) {
        // Signed out — reset all local state; guest feed effect will reload
        setAuthUser(null);
        setSavedProfile(null);
        setUserDog(null);
        setShowProfileForm(false);
        setMatchedDog(null);
        setActiveMatchId(null);
        setFeedDepleted(false);
        setDeck(null);
        setActiveFeed([]);
        deckBuiltRef.current = false;
        loadSeqRef.current += 1;
        resetDiscoverCache();
        setAuthLoading(false);
        return;
      }

      setAuthUser(user);
      setSniffing(isSniffing(user.uid));
      setProfileLoadFailed(false);
      getUserDogProfile(user.uid)
        .then((saved) => {
          if (saved) {
            setSavedProfile(saved);
            setUserDog(toFullProfile(saved, user.uid));
          } else {
            setShowProfileForm(true);
          }
        })
        // A failed read is not "no profile": offering to create one would overwrite theirs.
        .catch(() => setProfileLoadFailed(true))
        .finally(() => setAuthLoading(false));
    });
    return unsub;
  // router is stable — safe to exclude from deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleProfileSaved(saved: SavedDogProfile) {
    if (!authUser) return;
    const safeProfile: SavedDogProfile = {
      ...saved,
      playStyles: Array.isArray(saved.playStyles) ? saved.playStyles : [],
    };
    setProfileSaveError(null);
    setProfileSaving(true);
    try {
      const isFirstSave = !savedProfile;
      await saveUserDogProfile(authUser.uid, safeProfile);
      // Merge over the existing profile — the form payload carries none of the
      // server-only fields (ai/Vibe Check, lat/lng, trustScore, foundingPackNumber,
      // householdMemberIds), so a wholesale replace would blank them in local
      // state until a reload (empty Vibe Check on cards, distanceMiles = -1 for
      // every dog). Firestore is fine via { merge: true }; this keeps local state
      // in sync. Mirrors the profile page's handler.
      const merged: SavedDogProfile = savedProfile ? { ...savedProfile, ...safeProfile } : safeProfile;
      setSavedProfile(merged);
      setUserDog(toFullProfile(merged, authUser.uid));
      setShowProfileForm(false);
      const completed = isProfileComplete(safeProfile);
      trackEvent('profile_saved', {
        context: savedProfile ? 'discover_edit' : 'discover_onboarding',
        completed,
      });
      if (completed) {
        trackEvent('profile_completed', {
          context: savedProfile ? 'discover_edit' : 'discover_onboarding',
        });
      }
      // The promised payoff: the first time a profile is saved complete, show the
      // Dogtype reveal (share-first) before anything else. Later edits don't repeat it.
      const dogtype = isFirstSave && completed ? computeDogtype(merged) : null;
      if (dogtype) {
        setReveal({
          dogtype,
          name: merged.name,
          photo: getHeroPhoto(merged.photos, resolveHeroIndex(merged)) ?? undefined,
          focus: getHeroFocus(merged),
        });
      } else {
        flashSavedToast();
      }
      // A new member who arrived from a shared Pack Day goes back to it now
      // that they have a dog to RSVP with.
      const pendingPackDay = completed ? takePendingPackDay() : null;
      router.replace(pendingPackDay ? `/app/pack/${pendingPackDay}` : '/app');
    } catch {
      setProfileSaveError('We could not save your dog profile. Check your connection and try again.');
    } finally {
      setProfileSaving(false);
    }
  }

  // At the bottom of the screen, not the top: at the top it sat right over the
  // "Other dogs can't see you yet" notice for the three seconds a person was most
  // likely to be reading it.
  function flashSavedToast() {
    setProfileSavedToast(true);
    setTimeout(() => setProfileSavedToast(false), 4000);
  }

  // Deliberately does NOT clear feedDepleted up front. Clearing it swapped the
  // whole empty state for a skeleton card mid-query, so "Check again" flashed
  // the screen and then returned an identical-looking page — the user couldn't
  // tell a real re-query from a no-op. Leaving the empty state mounted lets the
  // button own its own pending state; the result below sets the flag either way.
  //
  // `background` is the window-focus / tab-visible refresh. It must not tear
  // down what the person is looking at: no skeleton card (that unmounted the
  // swipe stack and closed the details sheet every time they clicked back into
  // the window), no replacing the deck when nothing changed, and no wiping it
  // when the query fails — a dropped connection used to turn the deck into
  // "The neighborhood's still quiet".
  //
  // Reads are bounded (see lib/discover.ts): the dogs are queried by state and
  // reused for DISCOVER_CACHE_TTL_MS, so rebuilding the deck here costs no reads
  // unless that window has passed or the person explicitly asks (`force`).
  async function refreshDiscoverFeed(
    nextAuthUser: User,
    nextUserDog: DogProfile,
    { background = false, force = false }: { background?: boolean; force?: boolean } = {},
  ) {
    if (background) {
      if (backgroundRefreshRef.current) return; // visibilitychange + focus fire together
      backgroundRefreshRef.current = true;
    } else if (!deckBuiltRef.current || force) {
      // Only the first build, or a person pressing "Check again", shows progress.
      // Every later rebuild (radius change, a saved profile, coordinates arriving)
      // happens quietly under the card they're looking at.
      setFeedLoading(true);
    }

    const seq = ++loadSeqRef.current;
    try {
      // A press of "Check again" inside a minute of the last real read reuses it: the
      // dog list can't have changed meaningfully, and hammering the button must not
      // become hammering the database.
      const reallyForce = force && discoverCacheAgeMs() > 60 * 1000;
      const nextDeck = await loadDiscoverDeck(nextAuthUser.uid, nextUserDog, {
        radiusMiles: radiusRef.current,
        city: savedProfile?.city,
        state: savedProfile?.state,
        force: reallyForce,
      });
      if (seq !== loadSeqRef.current) return;
      const feed = nextDeck.dogs;
      const current = activeFeedRef.current;
      const unchanged =
        feed.length === current.length && feed.every((dog, i) => dog.id === current[i].id);
      if (!(background && unchanged)) setActiveFeed(feed);
      setDeck(nextDeck);
      deckBuiltRef.current = true;
      setFeedDepleted(feed.length === 0);
      // No cards left: back to the landing screen.
      if (feed.length === 0) { setSniffing(false); rememberSniffing(nextAuthUser.uid, false); }
      setFeedError(false);
      // Only a completed query counts as a check — a failed one must not be
      // able to render a timestamp claiming we looked.
      setLastCheckedAt(nextDeck.fetchedAt);
    } catch {
      if (seq !== loadSeqRef.current) return;
      if (!background && !deckBuiltRef.current) {
        setActiveFeed([]);
        setFeedDepleted(true);
        setFeedError(true);
        // The first query failed: say so instead of showing a skeleton forever.
        setDeck(null);
        deckBuiltRef.current = true;
      } else if (!background) {
        // A later explicit check failed: keep the deck, say so.
        setFeedError(true);
      }
    } finally {
      if (background) backgroundRefreshRef.current = false;
      else setFeedLoading(false);
    }
  }

  // ── Approximate location capture ───────────────────────────────────────────
  // Mirrors mobile/app/(tabs)/discover.tsx: once per session, if the profile
  // is complete and has no coords yet, request approximate browser location
  // and persist rounded coords to the public dog doc. Without this, mobile
  // users with coords can't see web-created profiles in their radius filter.
  const locationRequestedRef = useRef(false);
  useEffect(() => {
    if (!authUser || !savedProfile) return;
    if (locationRequestedRef.current) return;
    if (!isProfileComplete(savedProfile)) return;
    const alreadyHasCoords =
      typeof savedProfile.lat === 'number' && typeof savedProfile.lng === 'number';
    if (alreadyHasCoords) return;

    locationRequestedRef.current = true;
    requestApproxLocation().then(async (result) => {
      if (result.status !== 'granted' || !result.coords) return;
      const next: SavedDogProfile = {
        ...savedProfile,
        lat: result.coords.lat,
        lng: result.coords.lng,
      };
      try {
        await saveUserDogProfile(authUser.uid, next);
        setSavedProfile(next);
        setUserDog(toFullProfile(next, authUser.uid));
      } catch (error) {
        console.warn('Failed to persist approximate location', error);
      }
    });
  }, [authUser, savedProfile]);

  // ── Feed ──────────────────────────────────────────────────────────────────
  // Builds the deck on mount and whenever the profile or the radius changes. The dog
  // list itself comes from a 10-minute cache (lib/discover.ts), so this is cheap
  // after the first build, and every rebuild after it is quiet: it never swaps the
  // deck for a skeleton.
  useEffect(() => {
    if (!authUser || !userDog || !isProfileComplete(savedProfile ?? userDog)) return;

    refreshDiscoverFeed(authUser, userDog)
      .catch(() => { /* handled inside refreshDiscoverFeed */ });
  // refreshDiscoverFeed is re-created every render; the inputs that matter are listed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser, userDog, savedProfile, radiusMiles]);

  // Coming back to the tab or window re-checks only once the 10-minute window has
  // passed. Inside it, focus and visibility do nothing at all: no query, no state
  // change, so the card you were on (and an open details sheet) stay exactly as they are.
  useEffect(() => {
    if (!authUser || !userDog || !isProfileComplete(savedProfile ?? userDog)) return;

    function handleReturn() {
      if (document.visibilityState !== 'visible') return;
      if (discoverCacheAgeMs() < DISCOVER_CACHE_TTL_MS) return;
      refreshDiscoverFeed(authUser as User, userDog as DogProfile, { background: true })
        .catch(() => { /* handled inside refreshDiscoverFeed */ });
    }

    document.addEventListener('visibilitychange', handleReturn);
    window.addEventListener('focus', handleReturn);

    return () => {
      document.removeEventListener('visibilitychange', handleReturn);
      window.removeEventListener('focus', handleReturn);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser, userDog, savedProfile]);

  // ── Guest mode (no auth) ──────────────────────────────────────────────────
  // Guests no longer get a swipeable deck of demo dogs — a card that can be
  // liked but never reciprocates is the exact "fake feed" pattern that reads
  // as a lie the moment anyone checks. They see a real empty feed (0 real
  // dogs pre-auth by definition) and can opt into the labeled demo gallery.
  useEffect(() => {
    if (authLoading || authUser) return;
    setActiveFeed([]);
    setFeedDepleted(false);
  }, [authLoading, authUser]);

  // ── Derived ───────────────────────────────────────────────────────────────
  const profileIsComplete = isProfileComplete(savedProfile ?? (userDog as unknown as SavedDogProfile));
  const dogName           = savedProfile?.name ?? userDog?.name ?? '';

  function goSniffing(on: boolean) {
    setSniffing(on);
    if (authUser) rememberSniffing(authUser.uid, on);
  }

  // From the landing screen to the cards; a dog opened from the drop goes on top.
  function startSniffing(first?: FeedDog) {
    dismissPassUndo();
    const rest = activeFeed.filter((d) => d.id !== first?.id && !(authUser && hasSwiped(authUser.uid, d.ownerId)));
    const feed = first ? [first, ...rest] : rest;
    if (feed.length > 0) {
      setActiveFeed(feed);
      setDeckEpoch((n) => n + 1);
      setFeedDepleted(false);
    }
    goSniffing(true);
  }

  // ── SwipeStack callbacks ──────────────────────────────────────────────────
  // The compat object rides along from feed-build time. The feed rebuilds on
  // mount/visibilitychange/focus but NOT at the moment of the match, so if the
  // other owner changed their vaccination checkbox, energy or size in between,
  // the modal presented stale values as current — including the quality tier,
  // which vaccinated===false flips to 'blocked' on its own. Re-read and
  // recompute before showing it; fall back to the cached compat on any failure.
  async function refreshCompat(dog: FeedDog): Promise<FeedDog> {
    if (dog.isDemo) return dog;
    const ownerId = dog.ownerId ?? dog.firestoreId ?? dog.id;
    if (!ownerId || !userDog) return dog;
    try {
      const { db } = getFirebase();
      const snap = await getDoc(doc(db, 'dogs', ownerId));
      if (!snap.exists()) return dog;
      const fresh = toFullProfile(snap.data() as SavedDogProfile, ownerId);
      return {
        ...dog,
        vaccinated: fresh.vaccinated,
        rabiesExpiry: fresh.rabiesExpiry,
        compat: calculateCompatibility(userDog, fresh, dog.distanceMiles),
      };
    } catch {
      return dog;
    }
  }

  async function handleMatch(dog: FeedDog, matchId: string) {
    const fresh = await refreshCompat(dog);
    const uid = authUser?.uid;
    const reveal = uid && !fresh.isDemo
      ? await buildMatchReveal(uid, savedProfile, fresh.firestoreId ?? fresh.id, fresh.name)
      : null;
    setMatchReveal(reveal);
    setMatchedDog(fresh);
    setActiveMatchId(matchId);
    trackEvent('match_created', {
      match_id: matchId,
      dog_id: fresh.firestoreId ?? fresh.id,
      is_demo: fresh.isDemo,
      compatibility_score: fresh.compat.score,
    });
    // Once per account: the activation funnel counts the first match ever.
    trackFirstTime(authUser?.uid, 'first_match', 'first_match', {
      match_id: matchId,
      compatibility_score: fresh.compat.score,
    });
    // A pairing the engine flagged as a safety mismatch shouldn't get a 🎉
    // retention toast three seconds after the (deliberately sober) match modal.
    if (!hasHadFirstMatch && fresh.compat.quality !== 'blocked') {
      setHasHadFirstMatch(true);
      setTimeout(() => setShowRetentionHook(true), 3000);
    }
  }

  function continueAfterMatch() {
    setMatchReveal(null);
    setMatchedDog(null);
    setActiveMatchId(null);
  }

  function restoreSkippedDog(dog: FeedDog) {
    const uid = authUser?.uid;
    if (!uid) return;
    setActiveFeed((feed) => [
      dog,
      ...feed.filter((d) => d.id !== dog.id && !hasSwiped(uid, d.ownerId)),
    ]);
    setDeckEpoch((n) => n + 1);
    setFeedDepleted(false);
    goSniffing(true);
  }

  // A skip taken back (or a WOOF that didn't save) on the landing: the dog returns to the
  // drop without opening the cards. A farther dog never joins the deck's list.
  function restoreDropDog(dog: FeedDog) {
    const farther = !!deck?.fartherDogs.some((d) => d.id === dog.id);
    setActiveFeed((feed) => (farther ? [...feed] : [dog, ...feed.filter((d) => d.id !== dog.id)]));
    if (!farther) setFeedDepleted(false);
  }

  async function handleSniffAgain() {
    if (!authUser || !userDog || !deck || skippedBusy) return;
    dismissPassUndo();
    setSkippedBusy(true);
    setSkippedNote(null);
    let note: string;
    try {
      note = await seeSkippedDogsAgain(authUser.uid, skippedInRange(authUser.uid, deck));
      await refreshDiscoverFeed(authUser, userDog);
    } catch {
      note = 'We couldn’t bring back your skipped dogs. Check your connection and try again.';
    }
    setSkippedNote(note);
    setSkippedBusy(false);
    setTimeout(() => setSkippedNote(null), 4000);
  }

  async function handleSignOut() {
    try { await signOutUser(); } catch { /* ignore */ }
    // State reset + redirect happen via onAuthStateChanged → user=null branch above
  }

  // Recruit Card — the empty-deck "Invite" action previously shared a bare
  // text link. Sharing an actual image of the user's own dog (reusing the
  // same Trading Card export as the profile page) is a far stronger ask
  // than plain text, and doubles as free advertising the moment it's posted.
  async function handleShareRecruitCard() {
    if (!recruitCardRef.current || sharingRecruitCard || !authUser || !savedProfile) return;
    setSharingRecruitCard(true);
    trackEvent('recruit_card_share_click');
    try {
      const publicUrl = `${window.location.origin}/d/${toDogSlug(savedProfile.name, authUser.uid)}`;
      const result = await shareOrDownloadCard(
        recruitCardRef.current,
        `${savedProfile.name.toLowerCase().replace(/\s+/g, '-')}-needs-friends.png`,
        { publicUrl, dogName: savedProfile.name },
      );
      trackEvent('recruit_card_shared', { method: result });
    } catch {
      // html2canvas/share failures are non-critical — just let them retry.
    } finally {
      setSharingRecruitCard(false);
    }
  }

  const [inviteNote, setInviteNote] = useState<string | null>(null);

  // The share text names the dog and the city (both already public on the card) and
  // links to the quiz with ?ref=invite. Nothing about the sender's account goes in the
  // link: no uid, no profile id.
  function handleInviteFriend() {
    trackEvent('invite_friend_clicked', {
      source: feedDepleted ? 'empty_state' : 'discover',
    });
    const shareUrl = absoluteUrl('/quiz?ref=invite');
    const who = dogName || 'My dog';
    const city = savedProfile?.city?.trim();
    const message = city
      ? `${who} is looking for dog friends in ${city}. What's your dog's Dogtype? Take the quiz 🐾`
      : `${who} is looking for dog friends. What's your dog's Dogtype? Take the quiz 🐾`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator.share({
        title: 'GoDoggyDate',
        text: message,
        url: shareUrl,
      }).then(() => trackEvent('invite_shared', { method: 'share', source: feedDepleted ? 'empty_state' : 'discover' }))
        .catch(() => { /* user cancelled */ });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(`${message} ${shareUrl}`)
        .then(() => {
          trackEvent('invite_shared', { method: 'copy', source: feedDepleted ? 'empty_state' : 'discover' });
          setInviteNote('Invite copied. Paste it into a text or a post.');
          setTimeout(() => setInviteNote(null), 4000);
        })
        .catch(() => { /* ignore */ });
      return;
    }
    trackEvent('invite_shared', { method: 'email', source: feedDepleted ? 'empty_state' : 'discover' });
    window.location.href = `mailto:?subject=${encodeURIComponent('Join me on GoDoggyDate')}&body=${encodeURIComponent(`${message}\n\n${shareUrl}`)}`;
  }

  // The iPhone invite's words (mobile/components/GrowPackCard.tsx).
  async function handleInviteDogFriend() {
    trackEvent('invite_friend_clicked', { source: 'drop' });
    const text = `${dogName || 'My dog'} is on GoDoggyDate, playdates for dogs nearby. Come find us:`;
    const url = 'https://godoggydate.com';
    try {
      if (navigator.share) {
        await navigator.share({ text, url });
        trackEvent('invite_shared', { method: 'share', source: 'drop' });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      trackEvent('invite_shared', { method: 'copy', source: 'drop' });
      setInviteNote('Invite copied. Paste it into a text or a post.');
      setTimeout(() => setInviteNote(null), 4000);
    } catch { /* cancelled, or no clipboard */ }
  }

  // Distances need coordinates on both sides. Ask for them on purpose (a button), not
  // only once per session in the background: someone who dismissed the prompt can
  // still choose to share an approximate location later.
  async function handleUseLocation() {
    if (!authUser || !savedProfile || locationBusy) return;
    setLocationBusy(true);
    setLocationNote(null);
    const result = await requestApproxLocation();
    if (result.status === 'granted' && result.coords) {
      const next: SavedDogProfile = { ...savedProfile, lat: result.coords.lat, lng: result.coords.lng };
      try {
        await saveUserDogProfile(authUser.uid, next);
        setSavedProfile(next);
        setUserDog(toFullProfile(next, authUser.uid));
      } catch {
        setLocationNote('We couldn’t save your location. Try again.');
      }
    } else {
      setLocationNote(
        result.status === 'denied'
          ? 'Location is blocked for this site. Allow it in your browser settings to see distances; until then we match by city.'
          : 'This browser couldn’t work out where you are. We’ll keep matching by city.',
      );
    }
    setLocationBusy(false);
  }

  function changeRadius(miles: number) {
    radiusChosenRef.current = true;
    setRadiusMiles(miles);
    saveRadius(authUser?.uid, miles);
    trackEvent('discover_radius_changed', { miles });
  }

  // "Tell me when neighbors join": record the waitlist entry server-side, then offer
  // to turn on notifications (the one push is useless without them).
  useEffect(() => {
    if (!authUser) return;
    setWaitlisted(!!readWaitlistMemo(authUser.uid));
  }, [authUser]);

  async function handleJoinWaitlist() {
    if (!authUser || waitlistBusy) return;
    setWaitlistBusy(true);
    setWaitlistNote(null);
    try {
      const result = await joinLocalWaitlist(authUser.uid);
      setWaitlisted(true);
      trackEvent('waitlist_joined', { position: result.position, already: result.alreadyJoined });
      let pushNote: string;
      if (!isPushConfigured() || typeof Notification === 'undefined') {
        pushNote = 'Notifications aren’t available in this browser, so check back here.';
      } else if (Notification.permission === 'denied') {
        pushNote = 'Notifications are blocked for this site, so check back here. You can allow them in your browser settings.';
      } else {
        const enabled = await enablePushNotifications(authUser.uid).catch(() => false);
        pushNote = enabled
          ? 'We’ll send one notification when a neighbor joins.'
          : 'Notifications are off, so check back here.';
      }
      setWaitlistNote(pushNote);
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

  // ── Render ────────────────────────────────────────────────────────────────
  const visibleDogs = activeFeed;
  const densityLine = describeDensity(deck, visibleDogs);
  const lastCheckedLabel =
    lastCheckedAt === null
      ? null
      : new Date(lastCheckedAt).toLocaleTimeString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
        });

  const inRange = deck ? deck.inRangeCount - (authUser ? blockedSinceLoad(authUser.uid, deck) : 0) : 0;
  // Once the stack has run out its dogs are swiped, whatever the list still holds.
  const toMeet = authUser ? activeFeed.filter((d) => !hasSwiped(authUser.uid, d.ownerId)) : [];
  // Shown only with nobody left to meet, so every deck dog has been swiped. With a
  // radius, only measured dogs are ever said to be "within" it.
  const measuredDeck = deck?.scope === 'radius' ? deck.dogs.filter((d) => d.distanceMiles >= 0).length : 0;
  const seen = !deck ? 0 : deck.scope === 'radius'
    ? Math.max(0, deck.seenWithinCount + measuredDeck - (authUser ? blockedSinceLoad(authUser.uid, deck) : 0))
    : Math.max(0, inRange - toMeet.length);
  const skippedCount = authUser && deck ? skippedInRange(authUser.uid, deck).length : 0;

  // The radius control above the cards: only meaningful when distances can be measured.
  const radiusControl =
    deck?.scope === 'radius' ? (
      <div role="group" aria-label="Search radius" className="flex flex-wrap items-center justify-center gap-1.5">
        <span className="text-xs font-black text-brown">Radius</span>
        {DISCOVER_RADIUS_OPTIONS.map((miles) => (
          <button
            key={miles}
            type="button"
            onClick={() => changeRadius(miles)}
            aria-pressed={radiusMiles === miles}
            className={`chip min-h-[40px] px-3 text-xs ${radiusMiles === miles ? 'chip-active' : ''}`}
          >
            {miles} mi
          </button>
        ))}
      </div>
    ) : null;

  // Is the swipe deck on screen? It owns the whole viewport height (the card flexes to
  // fill it); every other state scrolls like a normal page.
  const showDeck = !authLoading && !!authUser && profileIsComplete && deck !== null && !feedDepleted && sniffing;
  const showLanding = !authLoading && !!authUser && profileIsComplete && !showDeck && (deck !== null || feedDepleted);
  const heroForShare = savedProfile ? getHeroPhoto(savedProfile.photos, resolveHeroIndex(savedProfile)) : null;
  const pushAvailable =
    typeof window !== 'undefined' &&
    isPushConfigured() &&
    typeof Notification !== 'undefined' &&
    Notification.permission !== 'denied';
  const coin = (
    <div
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 -rotate-[8deg] items-center justify-center rounded-full border-2 border-brown bg-cream text-brown shadow-[0_3px_0_rgba(42,31,74,0.28)]"
    >
      <PawIcon size={17} />
    </div>
  );

  if (authUser && profileLoadFailed) return <ProfileLoadError />;

  // Memorial mode: the owner's dog has passed away, so there is no deck to show.
  if (authUser && savedProfile?.memorialSince) {
    return (
      <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center text-brown">
        <span className="text-5xl" aria-hidden="true">🌈</span>
        <h1 className="font-display text-[28px] leading-tight">In loving memory of {savedProfile.name}</h1>
        <p className="text-[15px] font-bold leading-snug">{savedProfile.name} is out of Discover. Their Pupfile, photos and letters are still here whenever you want them.</p>
        <Link href="/app/profile" className="btn-primary px-6 py-3">Open {savedProfile.name}&apos;s Pupfile</Link>
      </div>
    );
  }

  return (
    <div
      className={`relative flex w-full flex-col overflow-x-hidden text-brown ${
        showDeck
          ? 'h-[calc(100dvh-5rem)] overflow-y-hidden lg:h-dvh'
          : 'min-h-[calc(100dvh-5rem)] lg:min-h-dvh'
      }`}
    >

      {/* Auth modal */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
      />

      {/* ── First-time payoff: the Dogtype reveal, right after the first save ── */}
      {reveal && (
        <DogtypeReveal
          dogtype={reveal.dogtype}
          dogName={reveal.name}
          photoUrl={reveal.photo}
          photoFocus={reveal.focus}
          onDone={() => {
            setReveal(null);
            flashSavedToast();
          }}
        />
      )}

      {/* ── Match celebration (fixed full-screen overlay) ────────────────── */}
      {matchedDog && activeMatchId && (
        <MatchModal
          dog={matchedDog}
          matchId={activeMatchId}
          reveal={matchReveal}
          onKeepSwiping={continueAfterMatch}
        />
      )}

      {/* ── Top bar: the paw coin and one Chewy title on the sky ───────────── */}
      {!showLanding && (
        <header className="flex min-h-12 shrink-0 items-center gap-2.5 px-4 pt-3">
          {showDeck ? (
            <>
              {/* Home tab carries the logo on phones, as in the app; on desktop the sidebar already shows it. */}
              <span className="shrink-0 lg:hidden"><BrandLogo height={28} /></span>
              <span className="hidden lg:block">{coin}</span>
              <h1 className="min-w-0 flex-1 font-display text-[22px] leading-none">Who wants to play?</h1>
            </>
          ) : (
            <span className="min-w-0 flex-1">
              <BrandLogo height={36} />
            </span>
          )}
          {!authLoading && !authUser && (
            <button
              onClick={() => setShowAuthModal(true)}
              className="btn-secondary min-h-[44px] shrink-0 px-4 py-1.5 text-sm"
            >
              Sign in
            </button>
          )}
          {!authLoading && authUser && showDeck && deck?.scope === 'radius' && (
            <button
              type="button"
              onClick={() => setShowRadius((v) => !v)}
              aria-expanded={showRadius}
              className="flex min-h-[44px] shrink-0 items-center rounded-full border-2 border-brown bg-cream px-3 text-xs font-black shadow-[inset_0_-3px_0_#E3D6BA]"
            >
              Within {radiusMiles} mi
            </button>
          )}
        </header>
      )}

      {/* ── Profile saved confirmation ───────────────────────────────────────
          In the page flow under the header (not a floating toast): a floating one
          sat over the "Other dogs can't see you yet" notice at the top for the
          seconds it was most likely being read, and at the bottom it covered the
          Skip / WOOF buttons on a phone. */}
      {profileSavedToast && (
        <div
          role="status"
          className="mx-4 mt-2 flex items-center gap-2 rounded-xl border-2 border-brown bg-cream px-4 py-2.5 shadow-[0_3px_0_rgba(42,31,74,0.15)]"
        >
          <PawIcon size={18} />
          <p className="text-sm font-black">Profile saved.{' '}
            {showDeck ? 'Swipe right to like, left to skip.' : ''}
          </p>
        </div>
      )}

      {/* ── Guest sign-in nudge — non-blocking inline banner ────────────── */}
      {!authLoading && !authUser && (
        <div className="mx-4 mt-2 flex items-center justify-between gap-3 rounded-xl border-2 border-brown bg-cream px-4 py-3">
          <p className="flex-1 text-sm font-extrabold leading-snug">
            Sign in to save your matches and start chatting.
          </p>
        </div>
      )}

      {/* ── Visibility warning ────────────────────────────────────────────
          Profile is complete from the owner's view (e.g. ZIP entered) but
          lacks any public-readable location anchor (city/state or coords),
          so other dogs can't discover them. Surfaced once the profile form
          is closed, and it stays until it's fixed: the "saved" confirmation is a
          separate strip above it, so it can't cover this. */}
      {!authLoading &&
        authUser &&
        savedProfile &&
        profileIsComplete &&
        !showProfileForm &&
        !reveal &&
        !isPubliclyDiscoverable(savedProfile) && (
        <div
          role="status"
          className={`mx-4 mt-2 flex items-center justify-between gap-3 rounded-xl border-2 border-brown border-l-[7px] border-l-amber-spine bg-amber px-3 py-2.5 ${profileSavedToast ? 'ring-2 ring-brown' : ''}`}
        >
          <p className="flex-1 text-sm font-extrabold leading-snug">
            <span className="font-black">Other dogs can&apos;t see {dogName || 'your dog'} yet.</span>{' '}
            A ZIP alone stays private. Add a city and state, or allow location, to be discoverable.
          </p>
          <button
            onClick={() => setShowProfileForm(true)}
            className="min-h-[44px] shrink-0 text-sm font-black underline underline-offset-2"
          >
            Edit profile
          </button>
        </div>
      )}

      {/* ── Profile setup overlay ────────────────────────────────────────── */}
      {showProfileForm && authUser && (
        <div className="absolute inset-0 z-30 bg-cream overflow-y-auto pt-14 pb-20">
          {profileSaveError && (
            <div className="sticky top-14 z-40 mx-auto w-full max-w-md px-4 pt-4">
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 shadow-sm">
                {profileSaveError}
              </div>
            </div>
          )}
          <DogProfileForm
            onSaved={handleProfileSaved}
            saving={profileSaving}
            initialProfile={savedProfile ?? undefined}
          />
        </div>
      )}

      {/* ── First-match celebration toast ────────────────────────────────── */}
      {showRetentionHook && (
        <div className="fixed bottom-24 left-1/2 z-40 flex w-80 -translate-x-1/2 items-center lg:bottom-8 lg:ml-32 gap-3 rounded-2xl border-2 border-brown bg-cream px-5 py-3 shadow-[0_6px_0_rgba(42,31,74,0.18)]">
          <span className="text-2xl shrink-0" aria-hidden="true">🎉</span>
          <p className="flex-1 text-sm font-extrabold">Mutual woof! Say hi first — someone has to, and dogs can&apos;t type.</p>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setShowRetentionHook(false)}
            className="flex h-11 w-11 shrink-0 items-center justify-center text-xl leading-none"
          >×</button>
        </div>
      )}

      {/* ── Discover content ─────────────────────────────────────────────── */}
      <div className={showDeck ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'flex flex-1 flex-col'}>
        <div className={`flex w-full flex-col ${showDeck ? 'min-h-0 flex-1' : 'flex-1'}`}>

          {/* Skeleton until auth, the profile AND the first deck query have all
              resolved: nothing is computed from an empty deck before that, so no
              density line or empty state can flash up first. Later rebuilds are
              quiet and never come back here. */}
          {(authLoading || (authUser && profileIsComplete && deck === null && !feedError)) && (
            <div className="relative mx-auto min-h-[60vh] w-full max-w-[34rem] flex-1 px-4 pt-2">
              <SkeletonCard />
            </div>
          )}

          {/* Profile incomplete gate — only shown after auth fully resolved */}
          {!authLoading && authUser && !profileIsComplete && (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <PawIcon size={56} />
              <p className="font-display text-2xl">
                Your dog can&apos;t make friends without a profile
              </p>
              <p className="max-w-xs text-sm font-extrabold text-brown-mid">
                Add your dog&apos;s breed, age, neighborhood,
                and at least one personality tag.
              </p>
              <button
                onClick={() => setShowProfileForm(true)}
                className="btn-primary px-8 py-3"
              >
                Finish the profile
              </button>
            </div>
          )}

          {/* The landing screen: before the cards are opened, and when they run out. */}
          {showLanding && authUser && savedProfile && (
            <Landing
              uid={authUser.uid}
              profile={savedProfile}
              deck={deck}
              dogs={toMeet}
              fartherDogs={(deck?.fartherDogs ?? []).filter((d) => !hasSwiped(authUser.uid, d.ownerId))}
              seen={seen}
              radiusMiles={radiusMiles}
              onRadius={changeRadius}
              onSniff={startSniffing}
              onSwiped={(dog) => setActiveFeed((feed) => feed.filter((d) => d.id !== dog.id))}
              onMatch={handleMatch}
              onRestore={restoreDropDog}
              onInvite={handleInviteDogFriend}
              inviteNote={inviteNote}
              waitlisted={waitlisted}
              waitlistBusy={waitlistBusy}
              waitlistNote={waitlistNote}
              pushAvailable={pushAvailable}
              onJoinWaitlist={handleJoinWaitlist}
              onLeaveWaitlist={handleLeaveWaitlist}
              skippedCount={skippedCount}
              skippedBusy={skippedBusy}
              onSniffAgain={handleSniffAgain}
              notice={
                <>
                  {feedError && (
                    <p role="status" className="mt-4 text-center text-[15px] font-black">We couldn’t check for dogs. Check your connection and try again.</p>
                  )}
                  {deck?.scope === 'none' && (
                    <div className="mt-4 flex flex-col items-center gap-3 text-center">
                      <p className="text-[14px] font-extrabold">Where should we look? Add a city and state, or share your approximate location.</p>
                      <button type="button" onClick={() => setShowProfileForm(true)} className="btn-primary w-full px-8 py-3">Add city &amp; state</button>
                      <button type="button" disabled={locationBusy} onClick={handleUseLocation} className="btn-secondary w-full px-8 py-3 text-base disabled:opacity-60">
                        {locationBusy ? 'Checking…' : 'Use my location'}
                      </button>
                    </div>
                  )}
                  {/* Distances need coordinates on both sides. Without them we match by city/state and say so. */}
                  {deck && deck.scope !== 'radius' && deck.scope !== 'none' && (
                    <div className="mt-3 text-center">
                      <p className="text-[13px] font-extrabold leading-snug text-brown-mid">
                        We&apos;re matching by {deck.scope === 'city' ? 'city' : 'state'} because we don&apos;t have your approximate location.
                      </p>
                      <button type="button" disabled={locationBusy} onClick={handleUseLocation} className="min-h-[44px] text-[13px] font-black text-rose underline underline-offset-2 disabled:opacity-60">
                        {locationBusy ? 'Checking…' : 'Share my approximate location'}
                      </button>
                    </div>
                  )}
                  {locationNote && <p role="status" className="mt-2 text-center text-[13px] font-extrabold">{locationNote}</p>}
                </>
              }
              footer={toMeet.length > 0 && !feedError ? null : (
                <>
                      {/* Recruit Card — the actual growth lever here is a stranger
                          seeing this dog's card and wanting one for their own, not a
                          bare text link. Same Trading Card export the profile page
                          uses, framed as an invitation instead of an identity card. */}
                      {savedProfile && (
                        <section aria-label={`${dogName}'s Card`} className="mt-7 flex items-center gap-4 pl-1.5">
                          <figure className="relative m-0 w-[140px] shrink-0 -rotate-[5deg] rounded-md bg-cream px-1.5 pt-1.5 shadow-[0_0_0_1.5px_#2A1F4A,0_8px_14px_rgba(42,31,74,0.26)]">
                            <Tape className="-top-2 left-11" width={46} height={15} rotate={4} />
                            <div className="h-[124px] overflow-hidden rounded-[3px] border-[1.5px] border-brown bg-[#5B4A3A]">
                              {heroForShare ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={heroForShare}
                                  alt={dogName}
                                  className="h-full w-full object-cover"
                                  style={{ objectPosition: getHeroFocus(savedProfile) ?? '50% 30%' }}
                                  draggable={false}
                                />
                              ) : (
                                <div className="flex h-full items-center justify-center bg-note text-brown"><PawIcon size={40} /></div>
                              )}
                            </div>
                            <figcaption className="truncate pb-1.5 pt-0.5 text-center font-display text-[26px] leading-none">{dogName}</figcaption>
                          </figure>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-extrabold leading-[19px]">
                              The more locals join, the sooner {dogName} finds a playdate.
                            </p>
                            <button
                              type="button"
                              onClick={handleShareRecruitCard}
                              disabled={sharingRecruitCard}
                              className="btn-secondary mt-2.5 flex min-h-12 w-full items-center justify-center gap-2 px-2 pb-1.5 pt-1 text-[15px] font-black leading-tight disabled:opacity-60"
                            >
                              <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" className="shrink-0">
                                <path d="M12 15.2V3.8M7 8.2l5-4.6 5 4.6M4.6 12.8v5.4a2 2 0 0 0 2 2h10.8a2 2 0 0 0 2-2v-5.4" fill="none" stroke="#2A1F4A" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                              <span className="min-w-0 [overflow-wrap:anywhere]">{sharingRecruitCard ? 'Preparing…' : `Share ${dogName}'s Card`}</span>
                            </button>
                          </div>
                          {/* The share export still captures the real Trading Card; it stays
                              off-screen so the page shows the polaroid above instead. */}
                          <div aria-hidden="true" className="pointer-events-none fixed -left-[9999px] top-0">
                            <DogTradingCard profile={savedProfile} innerRef={recruitCardRef} />
                          </div>
                        </section>
                      )}

                      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                        {/* Genuine re-query, but bounded: a press inside a minute of the
                            last real read reuses it (lib/discover.ts), so this can't be
                            turned into hammering the database. The button reports when
                            the last query actually completed. */}
                        <button
                          type="button"
                          disabled={feedLoading}
                          onClick={() => {
                            if (authUser && userDog) {
                              refreshDiscoverFeed(authUser, userDog, { force: true })
                                .catch(() => { /* handled inside refreshDiscoverFeed */ });
                            }
                          }}
                          className="btn-secondary min-h-[44px] px-5 py-1.5 text-sm disabled:opacity-60"
                        >
                          {feedLoading ? 'Checking…' : 'Check again'}
                        </button>
                        <button
                          type="button"
                          onClick={handleInviteFriend}
                          className="btn-secondary min-h-[44px] px-5 py-1.5 text-sm"
                        >
                          Invite dog parents{savedProfile?.city ? ` in ${savedProfile.city}` : ''}
                        </button>
                      </div>
                      {lastCheckedLabel && (
                        <p className="mt-2 text-center text-xs font-extrabold text-brown-mid">
                          Last checked {lastCheckedLabel}
                        </p>
                      )}
                      <div className="mt-1 flex flex-col items-center">
                        <button
                          type="button"
                          onClick={() => setShowDemoGallery((v) => !v)}
                          className="min-h-[44px] text-[13px] font-black underline underline-offset-2"
                        >
                          {showDemoGallery ? 'Hide demo' : 'See how matching works (demo)'}
                        </button>
                        <button
                          type="button"
                          onClick={handleSignOut}
                          className="min-h-[44px] text-[13px] font-extrabold text-brown-mid underline underline-offset-2"
                        >
                          Sign out
                        </button>
                      </div>
                      {showDemoGallery && (
                        <div className="mt-2 w-full">
                          <DemoGalleryGrid
                            dogs={buildDemoGalleryDogs(userDog ?? undefined)}
                            againstDogName={userDog?.name}
                          />
                        </div>
                      )}
                </>
              )}
            />
          )}

          {skippedNote && (
            <p
              role="status"
              className="fixed left-1/2 top-4 z-[60] w-max max-w-[90vw] -translate-x-1/2 rounded-full border-2 border-brown bg-cream px-5 py-2.5 text-center text-sm font-black text-brown shadow-[0_4px_0_rgba(42,31,74,0.2)]"
            >
              {skippedNote}
            </p>
          )}

          {/* Swipe feed — authenticated */}
          {showDeck && authUser && (
            <>
              {/* Same panel, one line: above a live deck only something already
                  due (overdue or today) earns space — swiping is the job here,
                  and a profile nudge can wait for the empty state. */}
              <TodayPanel dogId={authUser.uid} />
              {(densityLine || (showRadius && deck?.scope === 'radius') || (deck && deck.scope !== 'radius' && deck.scope !== 'none') || locationNote) && (
                <div className="mx-auto w-full max-w-[34rem] shrink-0 px-4 pt-1 text-center">
                  {densityLine && (
                    <p data-testid="density-line" className="text-xs font-extrabold text-brown">
                      {densityLine}
                    </p>
                  )}
                  {showRadius && deck?.scope === 'radius' && (
                    <div className="mt-1 rounded-xl border-2 border-brown bg-cream px-2 py-1.5">{radiusControl}</div>
                  )}
                  {deck && deck.scope !== 'radius' && deck.scope !== 'none' && (
                    <p className="mt-1 text-xs font-extrabold">
                      Matching by {deck.scope === 'city' ? 'city' : 'state'}: distances need your approximate location.{' '}
                      <button
                        type="button"
                        disabled={locationBusy}
                        onClick={handleUseLocation}
                        className="min-h-[44px] font-black underline underline-offset-2 disabled:opacity-60"
                      >
                        {locationBusy ? 'Checking…' : 'Share it'}
                      </button>
                    </p>
                  )}
                  {locationNote && <p role="status" className="mt-1 text-xs font-extrabold">{locationNote}</p>}
                </div>
              )}
              <div className="min-h-0 flex-1">
                <SwipeStack
                  key={deckEpoch}
                  dogs={activeFeed}
                  currentUserId={authUser.uid}
                  currentDogId={userDog?.id ?? authUser.uid}
                  onMatch={(dog, matchId) => handleMatch(dog as FeedDog, matchId)}
                  onEmpty={() => { setFeedDepleted(true); goSniffing(false); }}
                  onRestore={restoreSkippedDog}
                />
              </div>
            </>
          )}

          {/* Guest (signed out) — previously a swipeable deck of the same 15
              seed dogs handed to every visitor, likeable but unable to ever
              reciprocate: a card that "matches" pre-auth and can't actually
              match is the exact fake-feed pattern this audience checks for
              first. Sign-up prompt + an explicitly opt-in, non-swipeable
              demo instead. */}
          {!authLoading && !feedLoading && !authUser && (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <PawIcon size={56} />
              <h1 className="font-display text-2xl">See who&apos;s nearby</h1>
              <p className="max-w-xs text-sm font-extrabold leading-relaxed text-brown-mid">
                Sign up to see real dogs near you and start matching.
              </p>
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="btn-primary px-8 py-3"
              >
                Sign up free
              </button>
              <button
                type="button"
                onClick={() => setShowDemoGallery((v) => !v)}
                className="min-h-[44px] text-[13px] font-black underline underline-offset-2"
              >
                {showDemoGallery ? 'Hide demo' : 'See how matching works (demo)'}
              </button>
              {showDemoGallery && (
                <div className="mt-2 w-full">
                  {/* Signed out: no dog to score against, so let them sketch
                      one and watch the engine re-score live. */}
                  <DemoGalleryGrid dogs={[]} interactive />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
