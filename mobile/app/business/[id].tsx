// mobile/app/business/[id].tsx
// Booking with one business: what it is, your bookings with it, and the form.
// The dog is the caller's own, or one whose household they are in.
// Mirrors web/app/app/business/[id]/page.tsx.

import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import BookingRequest from '../../components/business/BookingRequest';
import MyBookings from '../../components/business/MyBookings';
import { callNumber, HoursList } from '../../components/business/ListingBits';
import { BackHeader, Gingham, Heading, InkLink, Label, Paper, PaperButton, PinkButton, Slip, type } from '../../components/pack/kit';
import { colors } from '../../constants/theme';
import { getBusiness } from '../../lib/business';
import { reportPlace } from '../../lib/places';
import { useSession } from '../../lib/session';
import { reloadBookings, useRereading } from '../../lib/useDogBookings';
import { webUrl } from '../../lib/webLinks';
import type { Business } from '../../../shared/business';
import { PLACE_CATEGORIES } from '../../../shared/places';

const first = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value) ?? '';

/** The place report Sniff Spots uses; a business with no spot yet goes to Support on the website. */
async function report(uid: string, spotId: string | null) {
  if (!spotId) {
    Linking.openURL(webUrl('/support')).catch(() => Alert.alert('Could not open link', 'Please try again in a moment.'));
    return;
  }
  const outcome = await reportPlace(uid, spotId);
  Alert.alert(outcome === 'reported' ? 'Report sent' : 'That didn’t go through',
    outcome === 'reported' ? 'Thanks, we review every report within 24 hours.' : 'Please check your connection and try again.');
}

function About({ business: b }: { business: Business }) {
  return (
    <Paper style={styles.about}>
      <Label style={styles.category}>{PLACE_CATEGORIES[b.category]?.label}</Label>
      <Heading size={26}>{b.name}</Heading>
      {!!b.about && <Text style={type.body}>{b.about}</Text>}
      <Text style={type.soft}>{[b.addressLine, b.city, b.state].filter(Boolean).join(', ')}</Text>
      <InkLink label={b.phone} accessibilityLabel={`Call ${b.name}, ${b.phone}`} onPress={() => callNumber(b.phone)} />
      <HoursList hours={b.hours} />
    </Paper>
  );
}

export default function BookingScreen() {
  const params = useLocalSearchParams<{ id?: string | string[]; dog?: string | string[] }>();
  const businessId = first(params.id);
  const { user, loading, profile, profileComplete, householdDogs } = useSession();
  const uid = user?.uid;
  // undefined while loading, null when this account can't book it.
  const [business, setBusiness] = useState<Business | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const aboutBottom = useRef(0);

  const load = useCallback(async () => {
    if (!uid) return;
    try {
      setBusiness(await getBusiness(businessId));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [uid, businessId]);
  useRereading(load);

  async function pull() {
    setRefreshing(true);
    await reloadBookings();
    setRefreshing(false);
  }

  /** A request went: read the list again and show where it landed. */
  function sent() {
    void reloadBookings();
    scroll.current?.scrollTo({ y: aboutBottom.current, animated: true });
  }

  // Their own finished dog, else a household dog; a household dog's booking links here by id.
  const dogs = [
    ...(uid && profileComplete && profile ? [{ dogId: uid, name: profile.name }] : []),
    ...householdDogs.map((d) => ({ dogId: d.dogId, name: d.profile.name })),
  ];
  const dog = dogs.find((d) => d.dogId === first(params.dog)) ?? dogs[0];
  const live = business?.status === 'live' ? business : null;

  return (
    <SafeAreaView style={styles.safe}>
      <Gingham />
      <BackHeader title="Book" onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/pack?view=spots'))} />
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void pull()} tintColor={colors.ink} />}
      >
        {!loading && !user && <Slip>Sign in to book.</Slip>}
        {failed && (
          <>
            <Slip tone="error">Couldn’t load this page. Check your connection and try again.</Slip>
            <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} />
          </>
        )}
        {(loading || (!!user && business === undefined && !failed)) && <ActivityIndicator color={colors.ink} />}
        {business !== undefined && !live && <Slip>This business isn’t taking bookings right now.</Slip>}
        {live && (
          <View onLayout={(e) => { aboutBottom.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height; }}>
            <About business={live} />
          </View>
        )}
        {!!uid && dog && <MyBookings dogId={dog.dogId} businessId={businessId} />}
        {!!uid && live && dog && <BookingRequest business={live} dog={dog} onSent={sent} />}
        {!!uid && live && !dog && (
          <Paper style={styles.about}>
            <Text style={type.strong}>Finish your dog’s profile, then you can book.</Text>
            <PinkButton label="Set up your dog’s profile" onPress={() => router.push('/onboarding')} />
          </Paper>
        )}
        {!!uid && live && <PaperButton icon="flag-outline" label="Report this business" onPress={() => void report(uid, live.spotId)} />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.sky },
  scroll: { padding: 16, gap: 12 },
  about: { gap: 8 },
  category: { textTransform: 'uppercase' },
});
