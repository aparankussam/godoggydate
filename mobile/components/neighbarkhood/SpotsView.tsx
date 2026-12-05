// The Pack tab's Sniff Spots view: type tiles, the city's ranked businesses (a
// type has a locked Apple map with numbered pins; All has none) and suggesting
// one; howls are on each place's page. The tab owns the scrolling and pull to refresh.
// Mirrors web/components/neighbarkhood/SpotsView.tsx.

import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { PaperButton, PinkButton, Slip, type } from '../pack/kit';
import { PLACE_TINTS, PlaceArt, TemplateArt } from './TileArt';
import Sheet from '../spots/Sheet';
import SpotMap from '../spots/SpotMap';
import SpotPoll, { type PollRow } from '../spots/SpotPoll';
import SuggestSpot from '../spots/SuggestSpot';
import VoteSheet from '../spots/VoteSheet';
import { listMyVotes, listSpots, spotPlaces, topHowl, type Howl, type PlaceDetails } from '../../lib/spots';
import { getBlockedUserIds, onBlocksChanged } from '../../lib/blocks';
import { placeErrorMessage } from '../../lib/places';
import { useSession } from '../../lib/session';
import { placeCityKey, PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, type PlaceCategory } from '../../../shared/places';
import { duplicateLine, SPOT_TOP } from '../../../shared/spots';

// No tile for 'other': those spots still show under All.
const FILTERS = [
  { key: null, label: 'All' },
  ...PLACE_CATEGORY_KEYS.filter((key) => key !== 'other').map((key) => ({ key, label: PLACE_CATEGORIES[key].label })),
];

interface Loaded {
  filter: PlaceCategory | null; rows: PollRow[]; total: number; mine: Map<string, Howl>; hasBlocks: boolean;
  /** Some listings couldn't be looked up. */
  lookupError: string | null;
}
type Open = { kind: 'suggest' } | { kind: 'vote'; spotId: string; place?: PlaceDetails; notice?: string };

export default function SpotsView({ reloadToken }: { reloadToken: number }) {
  const { user, profile, profileComplete } = useSession();
  const uid = user?.uid;
  const city = profile?.city?.trim() ?? '';
  const state = profile?.state?.trim() ?? '';
  const cityKey = city && state ? placeCityKey(city, state) : null;
  const [filter, setFilter] = useState<PlaceCategory | null>(null); // null: All
  const [expanded, setExpanded] = useState(false); // "See all" tapped
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [version, setVersion] = useState(0); // bumped after a vote
  const latest = useRef(0);

  const reload = useCallback(() => setVersion((n) => n + 1), []);

  // A block takes effect at once, even if the reload fails: no quote and no howl count until it has answered.
  useEffect(() => onBlocksChanged(() => {
    latest.current += 1; // a load already running read the old block list
    setData((d) => d && { ...d, hasBlocks: true, rows: d.rows.map((r) => ({ ...r, howl: null })) });
    reload();
  }), [reload]);

  const load = useCallback(async () => {
    if (!uid || !cityKey) return;
    const run = ++latest.current;
    setFailed(null);
    try {
      const [mine, blocked, lists] = await Promise.all([
        listMyVotes(uid),
        getBlockedUserIds(uid),
        // All: each type's top business; types with none drop out.
        filter ? listSpots(filter, cityKey).then((list) => [list])
          : Promise.all(PLACE_CATEGORY_KEYS.map((c) => listSpots(c, cityKey, 20).then((list) => list.slice(0, 1)))),
      ]);
      const all = lists.flat();
      const shown = filter && !expanded ? all.slice(0, SPOT_TOP) : all;
      const [{ found, error }, howls] = await Promise.all([
        spotPlaces(shown),
        // The quote is a bonus: without it (say, its index isn't deployed yet) the card still shows.
        Promise.all(shown.map((spot) => (spot.howls === 0 ? null : topHowl(spot.id, blocked).catch(() => {
          console.warn('Sniff Spots top howl unavailable');
          return null;
        })))),
      ]);
      // All has no map, so no rank to match one.
      const rows = shown.map((spot, i) => ({ spot, place: found.get(spot.id), howl: howls[i], rank: filter ? i + 1 : undefined }));
      const lookupError = error ? placeErrorMessage(error, 'We couldn’t get these listings from Apple Maps. Try again.') : null;
      if (run === latest.current) setData({ filter, rows, total: all.length, mine, hasBlocks: blocked.size > 0, lookupError });
    } catch (error) {
      // Without the error itself: nothing about a business is logged.
      console.warn('Failed to load Sniff Spots');
      if (run === latest.current) setFailed(placeErrorMessage(error, 'We couldn’t load Sniff Spots. Check your connection and try again.'));
    }
  }, [uid, cityKey, filter, expanded]);

  useFocusEffect(useCallback(() => { void load(); }, [load, reloadToken, version]));

  if (!uid) return null; // the tab shows the sign-in gate
  // The maps here must be Apple's.
  if (Platform.OS !== 'ios') return <Slip tone="info">Sniff Spots is on iPhone and the website for now.</Slip>;
  if (!cityKey) {
    return (
      <Slip tone="info">
        <Text style={type.body}>Add your city and state to your dog’s profile to see Sniff Spots near you.</Text>
        <PaperButton label="Go to my dog’s profile" onPress={() => router.push('/(tabs)/profile')} />
      </Slip>
    );
  }

  const current = data && data.filter === filter ? data : null;
  // A pin keeps its row's rank, even when one above it has no pin.
  const pins = filter ? current?.rows.flatMap((r) => (r.place && r.rank ? [{ id: r.spot.id, rank: r.rank, place: r.place }] : [])) ?? [] : [];
  const close = () => setOpen(null);
  const saved = () => { close(); reload(); };
  const vote = (row: PollRow) => setOpen({ kind: 'vote', spotId: row.spot.id, place: row.place });

  return (
    <View style={styles.wrap}>
      <Text style={type.soft}>Wag or growl at the businesses dogs here use.</Text>
      <View style={styles.grid}>
        {FILTERS.map((f) => {
          const selected = filter === f.key;
          const color = selected ? colors.cream : colors.ink;
          return (
            <Pressable
              key={f.label} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={f.label}
              onPress={() => { setFilter(f.key); setExpanded(false); }}
              style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
            >
              <View style={[styles.tile, { backgroundColor: selected ? colors.ink : f.key ? PLACE_TINTS[f.key] : colors.cream }]}>
                {f.key ? <PlaceArt category={f.key} color={color} /> : <TemplateArt type="all" color={color} />}
                <Text style={[styles.tileLabel, { color }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4}>{f.label}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {failed && (
        <>
          <Slip tone="error">{failed}</Slip>
          <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} />
        </>
      )}
      {!current && !failed && <ActivityIndicator color={colors.ink} />}
      {current && (
        <>
          {current.lookupError && (
            <>
              <Slip tone="error">{current.lookupError}</Slip>
              <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} />
            </>
          )}
          {pins.length > 0 && (
            <SpotMap
              places={pins.map((p) => p.place)} ranks={pins.map((p) => p.rank)}
              onOpen={(i) => router.push({ pathname: '/places/[id]', params: { id: pins[i].id } })}
            />
          )}
          {current.rows.length === 0 && !failed && (
            <Slip tone="info">{filter ? 'Nobody has suggested one here yet. Be the first.' : 'No spots here yet. Pick a type to suggest one.'}</Slip>
          )}
          <SpotPoll rows={current.rows} mine={current.mine} showType={!filter} hasBlocks={current.hasBlocks} onVote={profileComplete ? vote : undefined} />
          {filter && !expanded && current.total > SPOT_TOP && (
            <PaperButton small label={`See all ${current.total}`} onPress={() => setExpanded(true)} />
          )}
          {!profileComplete && <Slip tone="amber">Finish your dog’s profile to suggest, vote and reply.</Slip>}
          {filter && profileComplete && (
            <PinkButton label={`Suggest a ${PLACE_CATEGORIES[filter].noun}`} onPress={() => setOpen({ kind: 'suggest' })} />
          )}
        </>
      )}
      {/* One pop-up for both steps: iOS can't swap one modal for another in a single frame. */}
      <Sheet visible={!!open} onClose={close}>
        {open?.kind === 'suggest' && filter && (
          <SuggestSpot
            category={filter} near={`${city}, ${state}`} onClose={close}
            // Either way the next step is the vote; a duplicate says so first.
            onSuggested={({ spotId, exists }, place) => {
              setOpen({ kind: 'vote', spotId, place, notice: exists ? duplicateLine(filter) : undefined });
              reload();
            }}
          />
        )}
        {open?.kind === 'vote' && (
          <VoteSheet
            key={open.spotId} spotId={open.spotId} place={open.place} mine={data?.mine.get(open.spotId)}
            notice={open.notice} onSaved={saved} onClose={close}
          />
        )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3, rowGap: 6 },
  cell: { width: '25%', paddingHorizontal: 3 },
  tile: { aspectRatio: 1, borderWidth: 2, borderColor: colors.ink, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 3 },
  tileLabel: { alignSelf: 'stretch', textAlign: 'center', fontFamily: fonts.black, fontSize: 12 },
  pressed: { opacity: 0.7 },
});
