// The top of the Sniff Spots category: category tiles, then your spots and
// neighbors' spots, each with a one-tap "We go here", and the form to add one.
// The "Neighbors asking" requests are ordinary posts the category screen passes in.

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Glyph, Heading, Paper, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import WhereWeGoSection, { confirmRemoveSpot, spotsSharingCopy } from '../WhereWeGoSection';
import {
  listCityPackDays, listCityPlaces, listMyPlaceTags, listNewSpots, placeErrorMessage, removePlaceTag, tagPlace,
} from '../../lib/places';
import { useSession } from '../../lib/session';
import {
  goHereLine, groupSpots, packDayParks, placeCityKey, placeIdFor, PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, PLACE_TOP_NEIGHBORS,
  spotLine, type PlaceCategory, type SpotRow,
} from '../../../shared/places';
import { PLACE_ICONS } from '../../../shared/placeIcons';

interface Loaded { rows: SpotRow[]; tags: Awaited<ReturnType<typeof listMyPlaceTags>> }
type Group = 'asking' | 'yours' | 'neighbors';

const FILTERS = [
  { key: null, label: 'All', icon: 'view-grid' as const },
  ...PLACE_CATEGORY_KEYS.map((key) => ({ key, label: PLACE_CATEGORIES[key].label, icon: PLACE_ICONS[key] })),
];

interface Props {
  uid: string;
  /** A new one reads the places again. */
  reloadToken: number;
  /** The open requests, listed above your spots when `askingCount` is over 0. */
  asking?: ReactNode;
  askingCount?: number;
  /** Shows "Ask neighbors" at the top. */
  onAsk?: () => void;
}

export default function SniffSpots({ uid, reloadToken, asking, askingCount = 0, onAsk }: Props) {
  const { profile } = useSession();
  const city = profile?.city?.trim() ?? '';
  const state = profile?.state?.trim() ?? '';
  const cityKey = city && state ? placeCityKey(city, state) : null;
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<PlaceCategory | null>(null); // null: All
  const [adding, setAdding] = useState(false);
  const [closed, setClosed] = useState<Partial<Record<Group, boolean>>>({}); // all open at first
  const [seeAll, setSeeAll] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const savingRef = useRef(false); // state alone lets a same-frame double tap through
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!cityKey) return;
    const run = ++latest.current;
    setFailed(false);
    try {
      // shortcut: 200 places and 200 new spots across all categories; query by category once a city passes that.
      const [places, spots, events, tags] = await Promise.all([
        listCityPlaces(cityKey),
        listNewSpots(cityKey),
        listCityPackDays(city).catch(() => []), // a bonus: tagged places still list without it
        listMyPlaceTags(uid),
      ]);
      const parks: SpotRow[] = packDayParks(events, Date.now())
        .map((p) => ({ placeId: placeIdFor(cityKey, 'park', p.name), category: 'park', name: p.name }));
      const byId = new Map<string, SpotRow>();
      for (const row of [...places, ...spots, ...parks]) if (!byId.has(row.placeId)) byId.set(row.placeId, row);
      if (run === latest.current) setData({ rows: [...byId.values()], tags });
    } catch (error) {
      console.warn('Failed to load spots:', error);
      if (run === latest.current) setFailed(true);
    }
  }, [cityKey, city, uid]);

  useFocusEffect(useCallback(() => { void load(); }, [load, reloadToken]));

  async function toggle(row: SpotRow, own: boolean) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(row.placeId);
    try {
      if (own) await removePlaceTag(uid, row.placeId);
      else await tagPlace({ category: row.category, name: row.name, shareNew: true });
    } catch (error) {
      Alert.alert('That didn’t go through', own ? 'Please try again.' : placeErrorMessage(error, 'Please try again.'));
    }
    await load();
    // places/ and newSpots/ are rebuilt by a server trigger after the tag write, so
    // the read above can miss it (a removed last tag still listed). Read again later.
    // shortcut: a fixed wait, not a listener; move to onSnapshot if the trigger ever lags more.
    setTimeout(() => void load(), 2500);
    savingRef.current = false;
    setSaving(null);
  }

  const { yours, neighbors } = groupSpots(data?.rows ?? [], data?.tags ?? [], filter);
  const used = new Set([...(data?.rows ?? []), ...(data?.tags ?? [])].map((r) => r.category));

  function spot(row: SpotRow, own: boolean) {
    const line = own ? goHereLine(row.ownerCount) : spotLine(row.ownerCount, 'this place');
    return (
      <Paper key={row.placeId} style={styles.row}>
        {/* The place's page has its map link, Pack Days and "Report this place". */}
        <Pressable
          style={styles.place} accessibilityRole="link"
          onPress={() => router.push({ pathname: '/places/[id]', params: { id: row.placeId, name: row.name, city: row.city ?? city } })}
        >
          <Text style={type.strong}>{row.name}</Text>
          {line && <Text style={type.soft}>{line}</Text>}
          <Text style={type.small}>{PLACE_CATEGORIES[row.category]?.label}</Text>
        </Pressable>
        <PaperButton
          small label={own ? 'You go here' : 'We go here'} selected={own} icon={own ? 'check' : undefined}
          accessibilityLabel={own ? `You go here, ${row.name}. Tap to remove.` : `We go here, ${row.name}`}
          busy={saving === row.placeId} disabled={saving !== null}
          onPress={() => (own ? confirmRemoveSpot(row.name, () => void toggle(row, true)) : void toggle(row, false))}
        />
      </Paper>
    );
  }

  function section(key: Group, title: string, count: number, children: ReactNode) {
    const open = !closed[key];
    return (
      <View style={styles.section}>
        <Pressable
          style={styles.sectionHead} accessibilityRole="button" accessibilityState={{ expanded: open }}
          onPress={() => setClosed((c) => ({ ...c, [key]: open }))}
        >
          <Heading size={22} style={styles.sectionTitle}>{`${title} (${count})`}</Heading>
          <Glyph name={open ? 'chevron-up' : 'chevron-down'} size={24} />
        </Pressable>
        {open && children}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={type.soft}>The vets, parks and other places dogs here go.</Text>
      <View style={styles.actions}>
        {cityKey && <PaperButton label="Add a spot" icon="plus" expanded={adding} onPress={() => setAdding((open) => !open)} style={styles.action} />}
        {/* Asking has a lighter gate than posting; the server explains a refusal. */}
        {onAsk && <PinkButton label="Ask neighbors" onPress={onAsk} style={styles.action} />}
      </View>
      {!cityKey && <Slip tone="amber">Add your city and state to your dog’s profile to see places near you.</Slip>}
      {cityKey && (
        <>
          {adding && (
            <WhereWeGoSection
              city={city}
              // Shows the new spot, whatever was picked or closed.
              onAdded={() => { setFilter(null); setClosed((c) => ({ ...c, yours: false })); void load(); }}
            />
          )}
          <Paper padded={false} style={styles.grid}>
            {FILTERS.map((f) => {
              const selected = filter === f.key;
              const empty = !!data && (f.key ? !used.has(f.key) : used.size === 0);
              return (
                <Pressable
                  key={f.label} accessibilityRole="button" accessibilityState={{ selected }}
                  accessibilityLabel={empty ? `${f.label}, no spots yet` : f.label}
                  onPress={() => { setFilter(f.key); setSeeAll(false); }}
                  style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
                >
                  <View style={[styles.circle, empty && styles.circleEmpty, selected && styles.circleOn]}>
                    <Glyph name={f.icon} size={18} color={selected ? colors.cream : colors.ink} />
                  </View>
                  <Text style={styles.tileLabel} numberOfLines={2}>{f.label}</Text>
                </Pressable>
              );
            })}
          </Paper>
          {failed && (
            <>
              <Slip tone="error">We couldn’t load places. Check your connection and try again.</Slip>
              <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} />
            </>
          )}
        </>
      )}
      {askingCount > 0 && section('asking', 'Neighbors asking', askingCount, <View>{asking}</View>)}
      {cityKey && !data && !failed && <ActivityIndicator color={colors.ink} />}
      {cityKey && data && (
        <>
          {section('yours', 'Your spots', yours.length, yours.length > 0
            ? yours.map((row) => spot(row, true))
            : <Paper><Text style={type.soft}>You haven’t added a spot here yet.</Text></Paper>)}
          {section('neighbors', 'Neighbors’ spots', neighbors.length, (
            <>
              {neighbors.length > 0
                ? (seeAll ? neighbors : neighbors.slice(0, PLACE_TOP_NEIGHBORS)).map((row) => spot(row, false))
                : <Paper><Text style={type.soft}>No neighbors’ spots here yet.</Text></Paper>}
              {!seeAll && neighbors.length > PLACE_TOP_NEIGHBORS && <PaperButton small label="See all" onPress={() => setSeeAll(true)} />}
              {/* Stays by the "We go here" buttons; the open form says this itself. */}
              {!adding && <Text style={type.soft}>{spotsSharingCopy(city)}</Text>}
            </>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, marginBottom: 12 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 8, paddingHorizontal: 4, rowGap: 8 },
  tile: { width: '33.33%', minHeight: 62, alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  circle: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.creamDark },
  circleEmpty: { borderStyle: 'dashed', backgroundColor: colors.cream },
  circleOn: { backgroundColor: colors.ink },
  tileLabel: { alignSelf: 'stretch', textAlign: 'center', fontFamily: fonts.black, fontSize: 12, color: colors.ink },
  pressed: { opacity: 0.7 },
  section: { gap: 10 },
  sectionHead: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  place: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
});
