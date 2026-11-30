// The top of the Sniff Spots category: the places the city's Pack goes, each with
// a one-tap "We go here", and the form to add one. The requests under "Neighbors
// asking" are ordinary posts, listed by the category screen.

import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '../../constants/theme';
import { Heading, Paper, PaperButton, Slip, type } from '../pack/kit';
import WhereWeGoSection, { confirmRemoveSpot, spotsSharingCopy } from '../WhereWeGoSection';
import { formStyles } from './templates';
import {
  listCityPackDays, listCityPlaces, listMyPlaceTags, listNewSpots, placeErrorMessage, removePlaceTag, tagPlace,
} from '../../lib/places';
import { useSession } from '../../lib/session';
import {
  packDayParks, placeCityKey, placeIdFor, PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, spotLine, type PlaceCategory,
} from '../../../shared/places';

interface Row { placeId: string; category: PlaceCategory; name: string; ownerCount?: number }
interface Loaded { rows: Row[]; tags: Awaited<ReturnType<typeof listMyPlaceTags>> }

/** `reloadToken`: a new one reads the places again. */
export default function SniffSpots({ uid, reloadToken }: { uid: string; reloadToken: number }) {
  const { profile } = useSession();
  const city = profile?.city?.trim() ?? '';
  const state = profile?.state?.trim() ?? '';
  const cityKey = city && state ? placeCityKey(city, state) : null;
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<PlaceCategory | null>(null); // null: All
  const [adding, setAdding] = useState(false);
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
      const parks: Row[] = packDayParks(events, Date.now())
        .map((p) => ({ placeId: placeIdFor(cityKey, 'park', p.name), category: 'park', name: p.name }));
      const byId = new Map<string, Row>();
      for (const row of [...places, ...spots, ...parks]) if (!byId.has(row.placeId)) byId.set(row.placeId, row);
      // Counted places by count, then new spots by name.
      const rows = [...byId.values()]
        .sort((a, b) => (b.ownerCount ?? 0) - (a.ownerCount ?? 0) || a.name.localeCompare(b.name));
      if (run === latest.current) setData({ rows, tags });
    } catch (error) {
      console.warn('Failed to load spots:', error);
      if (run === latest.current) setFailed(true);
    }
  }, [cityKey, city, uid]);

  useFocusEffect(useCallback(() => { void load(); }, [load, reloadToken]));

  async function toggle(row: Row, own: boolean) {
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

  const shown = data?.rows.filter((r) => !filter || r.category === filter) ?? [];

  return (
    <View style={styles.wrap}>
      <Heading size={22}>Where the Pack goes</Heading>
      {!cityKey ? (
        <Slip tone="amber">Add your city and state to your dog’s profile to see places near you.</Slip>
      ) : (
        <>
          {/* The open form says this itself. */}
          {!adding && <Text style={type.soft}>{spotsSharingCopy(city)}</Text>}
          <View style={formStyles.chips}>
            <PaperButton small label="All" selected={!filter} onPress={() => setFilter(null)} />
            {PLACE_CATEGORY_KEYS.map((k) => (
              <PaperButton key={k} small label={PLACE_CATEGORIES[k].label} selected={filter === k} onPress={() => setFilter(k)} />
            ))}
          </View>
          {failed && (
            <>
              <Slip tone="error">We couldn’t load places. Check your connection and try again.</Slip>
              <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} />
            </>
          )}
          {!data && !failed && <ActivityIndicator color={colors.ink} />}
          {shown.map((row) => {
            const own = !!data?.tags.some((t) => t.placeId === row.placeId);
            return (
              <Paper key={row.placeId} style={styles.row}>
                {/* The place's page has its map link, Pack Days and "Report this place". */}
                <Pressable
                  style={styles.place} accessibilityRole="link"
                  onPress={() => router.push({ pathname: '/places/[id]', params: { id: row.placeId, name: row.name, city } })}
                >
                  <Text style={type.strong}>{row.name}</Text>
                  <Text style={type.soft}>{spotLine(row.ownerCount, 'this place')}</Text>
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
          })}
          {data && shown.length === 0 && <Paper><Text style={type.soft}>No spots yet. Add the first one.</Text></Paper>}
          <PaperButton small label="Add a spot" icon="plus" expanded={adding} onPress={() => setAdding((open) => !open)} />
          {adding && <WhereWeGoSection uid={uid} city={city} onChanged={() => void load()} refreshOn={data?.tags} />}
        </>
      )}
      <Heading size={22} style={styles.asking}>Neighbors asking</Heading>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  place: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  asking: { marginTop: 10 },
});
