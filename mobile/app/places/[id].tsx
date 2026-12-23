// mobile/app/places/[id].tsx
// One Sniff Spots business: score first, a movable Apple map and Directions, its
// howls, for a park the Pack Days there, and "Report this place". The name is looked
// up from the spot's Place ID each time; only the id travels in links.
// Mirrors web/components/spots/SpotPlace.tsx.

import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { BackHeader, Gingham, Heading, Paper, PaperButton, PinkButton, Slip, type } from '../../components/pack/kit';
import HowlList from '../../components/spots/HowlList';
import Sheet from '../../components/spots/Sheet';
import SpotMap from '../../components/spots/SpotMap';
import { ScoreBar, VoteButton } from '../../components/spots/SpotPoll';
import VoteSheet from '../../components/spots/VoteSheet';
import { getBlockedUserIds, onBlocksChanged } from '../../lib/blocks';
import { useSession } from '../../lib/session';
import { listCityPackDays, reportPlace } from '../../lib/places';
import { getMyVote, getSpot, spotPlaces, type Howl, type PlaceDetails } from '../../lib/spots';
import { formatPackDayWhen } from '../../../shared/packDay';
import { PLACE_CATEGORIES, type PackDayPark, packDayParkNamed } from '../../../shared/places';
import type { Spot } from '../../../shared/spots';
import { countsLine, directionsUrl, scoreFrom, scoreLabel } from '../../../shared/spotCards';

type Events = Awaited<ReturnType<typeof listCityPackDays>>;
/** No `place`: Apple has no details for it, or couldn't be asked. Its howls stay readable. */
interface Loaded { spot: Spot; place?: PlaceDetails; park?: PackDayPark<Events[number]>; blocked: Set<string>; mine?: Howl }

export default function PlaceScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const { user, profile, profileComplete } = useSession();
  const uid = user?.uid;
  const city = profile?.city?.trim() ?? '';
  // undefined while loading, null when it isn't listed.
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [error, setError] = useState(false);

  /** Open while voting: first vote, or a change to `mine`. */
  const [voting, setVoting] = useState<{ mine?: Howl } | null>(null);
  const [version, setVersion] = useState(0); // bumped after a vote change or a block
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  useEffect(() => onBlocksChanged(reload), [reload]);

  const load = useCallback(async () => {
    if (!uid) return;
    setError(false);
    try {
      const [spot, blocked] = await Promise.all([getSpot(id), getBlockedUserIds(uid)]);
      if (!spot) { setData(null); return; }
      const mine = (await getMyVote(uid, spot.id)) ?? undefined;
      const looked = await spotPlaces([spot]);
      const place = looked.found.get(spot.id);
      // Listed, but Apple gave no details: worth another try, not "gone".
      if (looked.error || !place) setError(true);
      const events = spot.category === 'park' && city ? await listCityPackDays(city).catch(() => []) : [];
      setData({ spot, place, blocked, mine, park: place && packDayParkNamed(events, place.name, Date.now()) });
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
  const businessId = data?.spot.businessId;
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
            <Paper style={styles.score}>
              <Heading size={24}>{place?.name ?? 'Details unavailable'}</Heading>
              {place && <Text style={type.small}>{place.address}</Text>}
              <View style={styles.scoreRow}>
                <Text style={styles.percent}>{scoreLabel(data.spot)}</Text>
                <Text style={type.strong}>{scoreFrom(data.spot)}</Text>
              </View>
              <ScoreBar spot={data.spot} />
              <Text style={type.small}>{countsLine(data.spot, data.blocked.size > 0)}</Text>
              {profileComplete
                ? <VoteButton voted={data.mine?.vote} name={place?.name ?? 'this listing'} onPress={() => setVoting({ mine: data.mine })} />
                : <Slip tone="amber">Finish your dog’s profile to vote and reply.</Slip>}
            </Paper>
            {place && <SpotMap movable places={[place]} />}
            {place && !!data.spot.placeIds[0] && (
              <PaperButton
                small label="Directions" icon="directions" accessibilityHint="Opens Apple Maps"
                onPress={() => Linking.openURL(directionsUrl(data.spot.placeIds[0], `${place.lat},${place.lng}`)).catch(() => Alert.alert('Apple Maps didn’t open', 'Please try again.'))}
              />
            )}
            {!!businessId && <PinkButton label="Book" onPress={() => router.push({ pathname: '/business/[id]', params: { id: businessId } })} />}

            <HowlList
              spotId={id} version={version} uid={uid} blocked={data.blocked} canTalk={profileComplete}
              onEdit={(howl) => setVoting({ mine: howl })} onChanged={reload}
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
        <Sheet visible={!!voting} onClose={() => setVoting(null)}>
          {voting && (
            <VoteSheet
              spotId={id} place={place} mine={voting.mine} onClose={() => setVoting(null)}
              onSaved={() => { setVoting(null); reload(); }}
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
  score: { gap: 8 },
  scoreRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  percent: { fontFamily: fonts.display, fontSize: 34, color: colors.ink },
  upcoming: { marginTop: 8 },
});
