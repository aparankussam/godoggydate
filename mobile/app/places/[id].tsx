// mobile/app/places/[id].tsx
// One Sniff Spots business: its name and address with an Apple map, a map link,
// for a park the Pack Days there, and "Report this place". The name is looked
// up from the spot's Place ID each time; only the id travels in the link.

import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, SafeAreaView, ScrollView, StyleSheet, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors } from '../../constants/theme';
import { BackHeader, Gingham, Heading, InkLink, Paper, PaperButton, Slip, type } from '../../components/pack/kit';
import SpotMap from '../../components/spots/SpotMap';
import { useSession } from '../../lib/session';
import { listCityPackDays, reportPlace } from '../../lib/places';
import { getSpot, spotPlaces, type PlaceDetails } from '../../lib/spots';
import { formatPackDayWhen } from '../../../shared/packDay';
import { PLACE_CATEGORIES, type PackDayPark, packDayParkNamed } from '../../../shared/places';
import type { Spot } from '../../../shared/spots';

type Events = Awaited<ReturnType<typeof listCityPackDays>>;
interface Loaded { spot: Spot; place: PlaceDetails; park?: PackDayPark<Events[number]> }

export default function PlaceScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const { user, profile } = useSession();
  const city = profile?.city?.trim() ?? '';
  // undefined while loading, null when it isn't listed.
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const spot = await getSpot(id);
      const looked = spot ? await spotPlaces([spot]) : undefined;
      if (looked?.error) throw looked.error;
      const place = spot ? looked?.found.get(spot.id) : undefined;
      if (!spot) { setData(null); return; }
      // Listed, but Apple gave no details: worth another try, not "gone".
      if (!place) throw new Error('No details for this listing');
      const events = spot.category === 'park' && city ? await listCityPackDays(city).catch(() => []) : [];
      setData({ spot, place, park: packDayParkNamed(events, place.name, Date.now()) });
    } catch {
      setError(true);
    }
  }, [id, city]);

  useEffect(() => { if (user) void load(); }, [user, load]);

  async function handleReport() {
    if (!user) return;
    const outcome = await reportPlace(user.uid, id);
    Alert.alert(outcome === 'reported' ? 'Report sent' : 'That didn’t go through',
      outcome === 'reported' ? 'Thanks. We review every report within 24 hours.' : 'Please check your connection and try again.');
  }

  const park = data?.park;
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
            <Slip tone="error">We couldn’t load this place. Check your connection and try again.</Slip>
            <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} />
          </>
        )}
        {data === null && !error && <Slip tone="info">This place isn’t listed any more.</Slip>}
        {data && (
          <>
            <Paper>
              <Heading size={26}>{data.place.name}</Heading>
              <Text style={type.soft}>{data.place.address}</Text>
              <Text style={type.small}>Wags: {data.spot.wags} · Growls: {data.spot.growls}</Text>
              <InkLink
                label="Open in Maps"
                onPress={() => Linking.openURL(`https://maps.apple.com/?q=${encodeURIComponent(data.place.name)}&ll=${data.place.lat},${data.place.lng}`)
                  .catch(() => undefined)}
              />
            </Paper>
            <SpotMap places={[data.place]} />

            {data.spot.category === 'park' && (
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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky },
  scroll: { padding: 16, gap: 12 },
  upcoming: { marginTop: 8 },
});
