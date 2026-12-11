// mobile/app/(tabs)/pack.tsx
// Pack Days — open group playdates at a public place. Mirrors
// web/app/app/pack/page.tsx: your events first, then what's coming up in your
// city, then other cities. A swipe deck needs a crowd; one meetup needs about
// six dogs, so this is how a small community gets its first real playdates.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Gingham, Glyph, type GlyphName, Heading, Paper, PaperButton, PinkButton, Slip, type } from '../../components/pack/kit';
import { useSession } from '../../lib/session';
import { useTourScroll, useTourTarget } from '../../lib/tourTargets';
import { listUpcomingPackDays } from '../../lib/packDay';
import { listPackGroups } from '../../lib/packGroup';
import { loadNewActivityCount, loadUpdates, onPostChanged, readSeenMap, readUpdatesSeen } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { trackEvent } from '../../lib/analytics';
import PackDayCard from '../../components/PackDayCard';
import { HostCard, PinnedRow } from '../../components/packHost/PackHostCard';
import { FilterChips, NoMatches } from '../../components/packHost/PackFilters';
import JoinSheet from '../../components/discover/JoinSheet';
import FrontScreen from '../../components/neighbarkhood/FrontScreen';
import MyBarksButton from '../../components/neighbarkhood/MyBarksButton';
import Composer from '../../components/neighbarkhood/Composer';
import SpotsView from '../../components/neighbarkhood/SpotsView';
import LostDogButton from '../../components/LostDogButton';
import type { PackDay } from '../../../shared/packDay';
import { matchesPackFilter, type PackFilter } from '../../../shared/packHostView';
import { listedPackGroups, packGroupScheduleLabel, type PackGroup } from '../../../shared/packGroup';
import { GRID_ORDER, newLines, type FeedFilter, type PostTemplate } from '../../../shared/cityFeed';

type PackView = 'days' | 'feed' | 'spots';

const VIEWS: { id: PackView; label: string; blurb?: string }[] = [
  { id: 'days', label: 'Pack Days', blurb: 'Open group playdates at a public place. Show up with your dog, meet the neighbors, and find the dogs yours actually clicks with. Free to join.' },
  { id: 'feed', label: 'Neighbarkhood' },
  { id: 'spots', label: 'Sniff Spots' },
];

const GATE_HEADINGS: Record<PackView, string> = {
  days: 'Sign in to find a Pack Day', feed: 'Sign in to see your neighbors', spots: 'Sign in to see Sniff Spots',
};

// Why hosting is worth the one tap — under the empty "Host the first one" card.
const HOST_BENEFITS: { icon: GlyphName; text: string }[] = [
  { icon: 'check-circle-outline', text: 'Free to host' },
  { icon: 'calendar-outline', text: 'Pick a park and a time' },
  { icon: 'bell-outline', text: 'We tell nearby dog owners for you' },
];

export default function PackDaysTab() {
  const { user, profile, profileComplete, loading: sessionLoading } = useSession();
  const [events, setEvents] = useState<PackDay[] | null>(null);
  const [groups, setGroups] = useState<{ mine: PackGroup[]; discover: PackGroup[] }>({ mine: [], discover: [] });
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [view, setView] = useState<PackView>('days');
  const [packFilter, setPackFilter] = useState<PackFilter | null>(null);
  // The Pack Day whose join sheet (rules and agree box) is open.
  const [joining, setJoining] = useState<PackDay | null>(null);
  // The tile the Neighbarkhood feed is filtered to.
  const [filter, setFilter] = useState<FeedFilter>('all');
  // The Neighbarkhood post form: shut, asking what kind, or open on a kind.
  const [barking, setBarking] = useState<PostTemplate | 'choose' | false>(false);
  useEffect(() => setBarking(false), [view]);

  // The Neighbarkhood's collapsed bar and its sheet of categories.
  const [collapsed, setCollapsed] = useState(false); // the grid has scrolled out of sight
  const [sheetOpen, setSheetOpen] = useState(false);
  const [newTotal, setNewTotal] = useState(0);
  const scroll = useRef<ScrollView>(null);
  const tourScroll = useTourScroll('pack', scroll);
  // The tour hops across the three view tabs.
  const viewSpots = { days: useTourTarget('pack-days'), feed: useTourTarget('pack-feed'), spots: useTourTarget('pack-spots') };
  const feedY = useRef(0);
  const gridEnd = useRef(0);
  const barHeight = useRef(62);
  const loadMore = useRef<(() => void) | null>(null);
  useEffect(() => {
    setCollapsed(false);
    setSheetOpen(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [view, barking]);

  /** The scroll position past which the grid is hidden under the bar. */
  const collapseAt = () => feedY.current + gridEnd.current - barHeight.current;

  function handleScroll({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) {
    if (view === 'days') return;
    const y = e.contentOffset.y;
    setCollapsed(view === 'feed' && gridEnd.current > 0 && y > collapseAt());
    if (e.contentSize.height - y - e.layoutMeasurement.height < e.layoutMeasurement.height / 2) loadMore.current?.();
  }

  // Links open a view with ?view= and a tile with ?filter=; cleared so the same link works again.
  const { view: viewParam, filter: filterParam } = useLocalSearchParams<{ view?: string; filter?: string }>();
  useEffect(() => {
    const target = VIEWS.find((v) => v.id === viewParam)?.id;
    const tile = GRID_ORDER.find((f) => f === filterParam);
    if (!target && !tile) return;
    if (target) setView(target);
    if (tile) {
      setFilter(tile);
      setBarking(false);
    }
    router.setParams({ view: undefined, filter: undefined });
  }, [viewParam, filterParam]);

  useFocusEffect(
    useCallback(() => {
      if (user) trackEvent('packday_list_open', {});
    }, [user]),
  );

  // Reload on every focus (and pull to refresh), so an event you just hosted,
  // joined or left shows up correctly when you come back from it.
  useFocusEffect(
    useCallback(() => {
      if (!user) return undefined;
      let active = true;
      setError(null);
      Promise.all([
        listUpcomingPackDays(),
        getBlockedUserIds(user.uid),
        // Groups are a bonus on this screen: if they can't load, the list still shows.
        listPackGroups(user.uid).catch(() => ({ mine: [], discover: [] })),
      ])
        .then(([list, blockedIds, loadedGroups]) => {
          if (!active) return;
          setEvents(list);
          setBlocked(blockedIds);
          setGroups(loadedGroups);
        })
        .catch((err) => {
          console.warn('Failed to load Pack Days:', err);
          if (active) setError('We couldn’t load Pack Days. Check your connection and try again.');
        })
        .finally(() => {
          if (active) setRefreshing(false);
        });
      return () => {
        active = false;
      };
    }, [user, reloadToken]),
  );

  // The one-line link to the Neighbarkhood; again on focus, so it goes once a category is opened.
  const [newCount, setNewCount] = useState(0);
  const myCity = profile?.city?.trim();
  useFocusEffect(
    useCallback(() => {
      if (!user || !myCity || view !== 'days') return undefined;
      let active = true;
      void getBlockedUserIds(user.uid)
        .then((ids) => loadNewActivityCount(myCity, user.uid, ids))
        .catch(() => 0)
        .then((n) => { if (active) setNewCount(n); });
      return () => { active = false; };
    }, [user, myCity, view, reloadToken]),
  );

  // The number on My Barks. A failed load shows none.
  const [barksNew, setBarksNew] = useState(0);
  // A post closed or deleted on screen may take its new line with it.
  const [ended, setEnded] = useState(0);
  useEffect(() => onPostChanged((_, post) => { if (!post || post.closedAtMs) setEnded((n) => n + 1); }), []);
  useFocusEffect(
    useCallback(() => {
      if (!user || !myCity || view !== 'feed') return undefined;
      let active = true;
      void (async () => {
        const ids = await getBlockedUserIds(user.uid);
        return newLines(await loadUpdates(user.uid, ids, await readUpdatesSeen(), await readSeenMap())).length;
      })()
        .catch((err) => {
          console.warn('Failed to load updates:', err);
          return 0;
        })
        .then((n) => { if (active) setBarksNew(n); });
      return () => { active = false; };
    }, [user, myCity, view, reloadToken, ended]),
  );

  const { mine, nearby, elsewhere, pinned, shown } = useMemo(() => {
    const uid = user?.uid ?? '';
    const visible = (events ?? []).filter((e) => !blocked.has(e.hostUid));
    const city = profile?.city?.trim().toLowerCase();
    const isMine = (e: PackDay) => e.hostUid === uid || e.attendeeUids.includes(uid);
    const now = new Date();
    const mine = visible.filter(isMine);
    const nearby = visible.filter((e) => !isMine(e) && (!city || e.city.trim().toLowerCase() === city));
    return {
      mine,
      nearby,
      elsewhere: visible.filter((e) => !isMine(e) && !!city && e.city.trim().toLowerCase() !== city),
      // Already sorted soonest first, so the first hosted one is the next one.
      pinned: mine.find((e) => e.hostUid === uid) ?? null,
      shown: nearby.filter((e) => !packFilter || matchesPackFilter(e, packFilter, now)),
    };
  }, [events, blocked, user, profile, packFilter]);

  function handleRefresh() {
    setRefreshing(true);
    setReloadToken((t) => t + 1);
  }

  const city = profile?.city?.trim().toLowerCase();
  const listedGroups = listedPackGroups(groups, blocked, city);

  function openGroup(id: string) {
    router.push({ pathname: '/pack/group/[id]', params: { id } });
  }

  function handleHost() {
    router.push('/pack/new');
  }

  if (sessionLoading) {
    return (
      <SafeAreaView style={styles.center}>
        <Gingham />
        <ActivityIndicator color={colors.ink} size="large" />
      </SafeAreaView>
    );
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.center}>
        <Gingham />
        <View style={styles.gateIcon}><Glyph name="tree" size={40} /></View>
        <Heading size={26} style={styles.gateTitle}>{GATE_HEADINGS[view]}</Heading>
        <PinkButton label="Sign in or sign up" onPress={() => router.replace('/welcome')} style={styles.gateBtn} />
      </SafeAreaView>
    );
  }

  const canHost = profileComplete;
  const anyEvents = mine.length + nearby.length + elsewhere.length > 0;
  const showHome = view === 'feed' && !!myCity;
  const blurb = VIEWS.find((v) => v.id === view)?.blurb;

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <View style={styles.body}>
      <ScrollView
        ref={scroll}
        onScroll={(e) => { handleScroll(e); tourScroll.onScroll(e); }}
        scrollEventThrottle={16}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.ink} />}
      >
        <View style={styles.headerRow}>
          <View style={styles.titleRow}>
            <Text style={styles.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{VIEWS.find((v) => v.id === view)?.label}</Text>
          </View>
          {view === 'days' && canHost && anyEvents && (
            <PaperButton small label="Host one" icon="plus" onPress={handleHost} accessibilityLabel="Host a Pack Day" />
          )}
        </View>
        {!!blurb && <Text style={styles.subtitle}>{blurb}</Text>}

        <View style={[styles.switchRow, !blurb && styles.switchRowTop]}>
          {VIEWS.map((v) => (
            <Pressable
              key={v.id}
              ref={viewSpots[v.id].ref}
              onLayout={viewSpots[v.id].onLayout}
              onPress={() => setView(v.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: view === v.id }}
              accessibilityLabel={v.label}
              style={[styles.chip, view === v.id && styles.chipOn]}
            >
              <Text
                style={[styles.chipText, view === v.id && { color: colors.cream }]}
                numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4}
              >{v.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Never behind a finished profile or a city. */}
        {view === 'feed' && !profile?.memorialSince && (
          <LostDogButton uid={user.uid} dogName={profile?.name?.trim() || 'Your dog'} />
        )}

        {view === 'feed' && (barking
          // Closing the form remounts the front screen, which reloads its counts.
          ? <Composer template={barking === 'choose' ? undefined : barking} onPosted={() => setBarking(false)} onCancel={() => setBarking(false)} />
          : (
            <View onLayout={(e) => { feedY.current = e.nativeEvent.layout.y; }}>
              <FrontScreen
                uid={user.uid}
                city={myCity}
                filter={filter}
                onFilter={setFilter}
                reloadToken={reloadToken}
                barksNew={barksNew}
                sheetOpen={sheetOpen}
                onCloseSheet={() => setSheetOpen(false)}
                onNewTotal={setNewTotal}
                onShowList={() => scroll.current?.scrollTo({ y: collapseAt() + 1, animated: true })}
                onGridEnd={(y) => { gridEnd.current = y; }}
                loadMoreRef={loadMore}
                onPost={canHost ? setBarking : undefined}
              />
            </View>
          )
        )}

        {view === 'spots' && <SpotsView reloadToken={reloadToken} />}

        {view === 'days' && canHost && <HostCard onPress={handleHost} />}
        {view === 'days' && pinned && <PinnedRow event={pinned} now={new Date()} />}

        {view === 'days' && !canHost && events && (
          <Paper style={styles.setupCard}>
            <Heading size={24} style={styles.centerText}>Add your dog to join in</Heading>
            <Text style={[type.soft, styles.centerText, styles.setupBody]}>Finish your dog’s profile to RSVP or host a Pack Day.</Text>
            <PinkButton label="Set up my dog" onPress={() => router.push('/(tabs)/profile')} />
          </Paper>
        )}

        {view === 'days' && (<>
        {error && (
          <Slip tone="error" style={styles.block}>
            <Text style={type.body}>{error}</Text>
            <PaperButton small label="Retry" icon="refresh" onPress={() => setReloadToken((t) => t + 1)} style={styles.retryBtn} />
          </Slip>
        )}

        {!events && !error && (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.ink} size="large" />
          </View>
        )}

        {mine.length > 0 && (
          <View style={styles.section}>
            <Heading size={22} style={styles.sectionLabel}>Yours</Heading>
            {mine.map((e) => (
              <PackDayCard key={e.id} event={e} badge={e.hostUid === user.uid ? 'hosting' : 'going'} />
            ))}
          </View>
        )}

        {events && (
          <View style={styles.section}>
            <Heading size={22} style={styles.sectionLabel}>
              {profile?.city ? `Coming up in ${profile.city}` : 'Coming up'}
            </Heading>
            {nearby.length === 0 ? (
              <Paper style={styles.emptyCard}>
                <Glyph name="tree" size={40} />
                <Heading size={24} style={[styles.centerText, styles.emptyTitle]}>
                  {profile?.city ? `Host ${profile.city}’s first Pack Day` : 'Nothing on the calendar yet'}
                </Heading>
                <Text style={[type.soft, styles.centerText]}>
                  Pick your usual park and a Saturday morning, and host the first one. Six dogs is plenty.{elsewhere.length > 0 ? ' Pack Days in nearby cities are below.' : ''}
                </Text>
                <View style={styles.benefitList}>
                  {HOST_BENEFITS.map((b) => (
                    <View key={b.text} style={styles.benefitRow}>
                      <Glyph name={b.icon} size={16} />
                      <Text style={styles.benefitText}>{b.text}</Text>
                    </View>
                  ))}
                </View>
                {canHost && <PinkButton label="Host a Pack Day" icon="tree" onPress={handleHost} style={styles.emptyBtn} />}
              </Paper>
            ) : (
              <>
                <FilterChips active={packFilter} onPick={setPackFilter} />
                {shown.length === 0 && <NoMatches canHost={canHost} onHost={handleHost} />}
                {shown.map((e) => <PackDayCard key={e.id} event={e} onSave={canHost ? setJoining : undefined} />)}
              </>
            )}
          </View>
        )}

        {newCount > 0 && !!myCity && (
          <Pressable
            onPress={() => setView('feed')}
            accessibilityRole="button"
            style={styles.newRow}
          >
            <View style={styles.newIcon}><Glyph name="chat-outline" size={18} /></View>
            <Text style={styles.newText}>{newCount} new in the Neighbarkhood</Text>
            <Glyph name="chevron-right" size={18} />
          </Pressable>
        )}

        {events && (listedGroups.length > 0 || canHost) && (
          <View style={styles.section}>
            <Heading size={22} style={styles.sectionLabel}>Standing groups</Heading>
            {listedGroups.map((g) => (
              <Pressable
                key={g.id}
                onPress={() => openGroup(g.id)}
                style={({ pressed }) => [styles.groupCard, pressed && { opacity: 0.85 }]}
                accessibilityRole="button"
                accessibilityLabel={`${g.name}, ${packGroupScheduleLabel(g)}`}
              >
                <Text style={styles.groupName}>{g.name}</Text>
                <Text style={styles.groupMeta}>
                  {packGroupScheduleLabel(g)}{g.tags.length ? ` · ${g.tags.join(', ')}` : ''}{g.status === 'paused' ? ' · Paused' : ''}
                </Text>
                <Text style={styles.groupMeta}>{g.memberUids.length} following{g.hostUid === user.uid ? ' · You host' : g.memberUids.includes(user.uid) ? ' · Following' : ''}</Text>
              </Pressable>
            ))}
            {canHost && (
              <PaperButton small label="Start a repeating group" icon="plus" onPress={() => router.push('/pack/group/new')} />
            )}
          </View>
        )}

        {elsewhere.length > 0 && (
          <View style={styles.section}>
            <Heading size={22} style={styles.sectionLabel}>{nearby.length === 0 ? 'Upcoming in nearby cities' : 'Other cities'}</Heading>
            {elsewhere.map((e) => <PackDayCard key={e.id} event={e} onSave={canHost ? setJoining : undefined} />)}
          </View>
        )}
        </>)}
      </ScrollView>
      {showHome && !barking && collapsed && (
        // Over the list rather than above it, so nothing jumps when it appears.
        <View style={styles.bar} onLayout={(e) => { barHeight.current = e.nativeEvent.layout.height; }}>
          <PaperButton
            small
            label={newTotal > 0 ? `Categories · ${newTotal} new` : 'Categories'}
            expanded={sheetOpen}
            onPress={() => setSheetOpen(true)}
            style={styles.barCategories}
            maxTextScale={1.4}
          />
          {!profile?.memorialSince && (
            <LostDogButton uid={user.uid} dogName={profile?.name?.trim() || 'Your dog'} compact where="neighbarkhood" />
          )}
          <MyBarksButton
            count={barksNew}
            onPress={() => { setFilter('mine'); scroll.current?.scrollTo({ y: collapseAt() + 1, animated: true }); }}
          />
        </View>
      )}
      </View>
      <JoinSheet
        event={joining}
        onClose={() => setJoining(null)}
        onJoined={(e) => {
          setEvents((list) => list && list.map((x) => (x.id === e.id ? { ...x, attendeeUids: [...x.attendeeUids, user.uid] } : x)));
          setJoining(null);
        }}
      />
      {view === 'feed' && !barking && !!profile?.city?.trim() && (
        <View style={styles.barkBar}>
          {canHost
            // The form opens on the selected tile's type; All and My Barks ask first.
            ? <PinkButton label="Bark to your neighbors" maxTextScale={1.4} onPress={() => setBarking(filter === 'all' || filter === 'mine' ? 'choose' : filter)} />
            : <Text style={type.body}>Finish your dog’s profile to post to your neighbors.</Text>}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  center: {
    flex: 1,
    backgroundColor: colors.sky,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 },
  body: { flex: 1 },
  bar: {
    position: 'absolute', top: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.cream, borderBottomWidth: 2, borderColor: colors.ink,
  },
  barCategories: { flexShrink: 1 },
  switchRowTop: { marginTop: 10 },
  barkBar: { paddingHorizontal: 16, paddingVertical: 8 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 52,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 34, color: colors.ink, flexShrink: 1 },
  subtitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
    marginTop: 6,
    marginBottom: 20,
  },
  centerText: { textAlign: 'center' },
  setupCard: { alignItems: 'stretch', marginBottom: 22, gap: 4 },
  setupBody: { marginBottom: 12 },
  block: { marginBottom: 20 },
  retryBtn: { alignSelf: 'flex-start', marginTop: 10 },
  // One bordered track holding both, so it reads as "pick one of these"
  // rather than three separate buttons.
  switchRow: {
    flexDirection: 'row', alignSelf: 'flex-start', gap: 2, padding: 3, marginBottom: 16,
    borderWidth: 2, borderColor: colors.ink, borderRadius: 999, backgroundColor: colors.cream,
  },
  chip: { flexShrink: 1, minWidth: 44, minHeight: 44, paddingHorizontal: 12, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.ink },
  chipText: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  loadingBox: { paddingVertical: 64, alignItems: 'center' },
  section: { marginBottom: 14 },
  sectionLabel: { marginBottom: 12 },
  groupCard: {
    backgroundColor: colors.cream,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 16,
    padding: 14,
    gap: 3,
    marginBottom: 10,
  },
  groupName: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
  groupMeta: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.brownMid },
  emptyCard: { alignItems: 'center', gap: 6 },
  emptyTitle: { marginTop: 4 },
  emptyBtn: { marginTop: 12, alignSelf: 'stretch' },
  benefitList: { alignSelf: 'stretch', gap: 6, marginTop: 10 },
  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  benefitText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.ink },
  newRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, marginBottom: 14,
    borderWidth: 2, borderColor: colors.ink, borderRadius: 16, backgroundColor: colors.cream,
  },
  newIcon: {
    width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: colors.ink,
    backgroundColor: colors.note, alignItems: 'center', justifyContent: 'center',
  },
  newText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  gateIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  gateTitle: { textAlign: 'center', marginBottom: 18 },
  gateBtn: { alignSelf: 'stretch' },
});
