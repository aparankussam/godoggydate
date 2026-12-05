// mobile/app/places/[id].tsx
// One Sniff Spots business: its name and address with an Apple map, a map link,
// its howls, for a park the Pack Days there, and "Report this place". The name is looked
// up from the spot's Place ID each time; only the id travels in the link.

import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, SafeAreaView, ScrollView, StyleSheet, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors } from '../../constants/theme';
import { BackHeader, Gingham, Heading, InkLink, Paper, PaperButton, Slip, type } from '../../components/pack/kit';
import HowlList from '../../components/spots/HowlList';
import Sheet from '../../components/spots/Sheet';
import SpotMap from '../../components/spots/SpotMap';
import VoteSheet from '../../components/spots/VoteSheet';
import { getBlockedUserIds, onBlocksChanged } from '../../lib/blocks';
import { useSession } from '../../lib/session';
import { listCityPackDays, reportPlace } from '../../lib/places';
import { getSpot, spotPlaces, type Howl, type PlaceDetails } from '../../lib/spots';
import { formatPackDayWhen } from '../../../shared/packDay';
import { PLACE_CATEGORIES, type PackDayPark, packDayParkNamed } from '../../../shared/places';
import type { Spot } from '../../../shared/spots';

type Events = Awaited<ReturnType<typeof listCityPackDays>>;
/** No `place`: Apple has no details for it, or couldn't be asked. Its howls stay readable. */
interface Loaded { spot: Spot; place?: PlaceDetails; park?: PackDayPark<Events[number]>; blocked: Set<string> }

export default function PlaceScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const { user, profile, profileComplete } = useSession();
  const uid = user?.uid;
  const city = profile?.city?.trim() ?? '';
  // undefined while loading, null when it isn't listed.
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [error, setError] = useState(false);

  const [editing, setEditing] = useState<Howl | null>(null);
  const [version, setVersion] = useState(0); // bumped after a vote change or a block
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  useEffect(() => onBlocksChanged(reload), [reload]);

  const load = useCallback(async () => {
    if (!uid) return;
    setError(false);
    try {
      const [spot, blocked] = await Promise.all([getSpot(id), getBlockedUserIds(uid)]);
      if (!spot) { setData(null); return; }
      const looked = await spotPlaces([spot]);
      const place = looked.found.get(spot.id);
      // Listed, but Apple gave no details: worth another try, not "gone".
      if (looked.error || !place) setError(true);
      const events = spot.category === 'park' && city ? await listCityPackDays(city).catch(() => []) : [];
      setData({ spot, place, blocked, park: place && packDayParkNamed(events, place.name, Date.now()) });
    } catch {
      setError(true);
    }
  }, [id, city, uid]);

  useEffect(() => { void load(); }, [load, version]);

  async function handleReport() {
    if (!user) return;
    const outcome = await reportPlace(user.uid, id);
    Alert.alert(outcome === 'reported' ? 'Report sent' : 'That didn’t go through',
      outcome === 'reported' ? 'Thanks. We review every report within 24 hours.' : 'Please check your connection and try again.');
  }

  const park = data?.park;
  const place = data?.place;
  return (
    <SafeAreaView style={styles.safe}>
      <Gingham />
      <BackHeader
        title={(data && PLACE_CATEGORIES[data.spot.category]?.label) || 'Place'}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/pack?view=spots'))}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        {!user && <Slip tone="info">Sign in to see this place.</Slip>}
        {!!user && data === undefined && !error && <ActivityIndicator color={colors.ink} />}
        {error && (
          <>
            <Slip tone="error">{data ? 'We couldn’t get this listing from Apple Maps. Try again.' : 'We couldn’t load this place. Check your connection and try again.'}</Slip>
            <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} />
          </>
        )}
        {data === null && !error && <Slip tone="info">This place isn’t listed any more.</Slip>}
        {data && !!uid && (
          <>
            <Paper>
              <Heading size={26}>{place?.name ?? 'Details unavailable'}</Heading>
              {place && <Text style={type.soft}>{place.address}</Text>}
              <Text style={type.small}>Wags: {data.spot.wags} · Growls: {data.spot.growls}</Text>
              {place && (
                <InkLink
                  label="Open in Maps"
                  onPress={() => Linking.openURL(`https://maps.apple.com/?q=${encodeURIComponent(place.name)}&ll=${place.lat},${place.lng}`)
                    .catch(() => undefined)}
                />
              )}
            </Paper>
            {place && <SpotMap places={[place]} />}

            <HowlList
              spotId={id} version={version} uid={uid} blocked={data.blocked} canTalk={profileComplete}
              onEdit={setEditing} onChanged={reload}
            />

            {data.spot.category === 'park' && place && (
              <Paper>
                <Heading size={20}>Pack Days here</Heading>
                <Text style={type.body}>
                  {park && park.held > 0 ? `${park.held} Pack Day${park.held === 1 ? '' : 's'} held here so far.` : 'No Pack Days held here yet.'}
                </Text>
                {park?.upcoming.map((e) => (
                  <Pressable key={e.id} onPress={() => router.push({ pathname: '/pack/[id]', params: { id: e.id } })} accessibilityRole="button">
                    <Text style={[type.strong, styles.upcoming]}>{formatPackDayWhen(e)} · {e.title}</Text>
                  </Pressable>
                ))}
                {!park?.upcoming.length && <Text style={type.small}>Nothing coming up. Host one from the Pack tab.</Text>}
              </Paper>
            )}

            <PaperButton icon="flag-outline" label="Report this place" onPress={handleReport} />
          </>
        )}
        <Sheet visible={!!editing} onClose={() => setEditing(null)}>
          {editing && (
            <VoteSheet
              spotId={id} place={place} mine={editing} onClose={() => setEditing(null)}
              onSaved={() => { setEditing(null); reload(); }}
            />
          )}
        </Sheet>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky },
  scroll: { padding: 16, gap: 12 },
  upcoming: { marginTop: 8 },
});
