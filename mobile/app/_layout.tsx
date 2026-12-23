import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { Stack, router, type Href } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { StripeProvider } from '@stripe/stripe-react-native';
import { useFonts } from 'expo-font';
import { Chewy_400Regular } from '@expo-google-fonts/chewy';
import { Caveat_700Bold } from '@expo-google-fonts/caveat';
import {
  Nunito_400Regular,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_900Black,
} from '@expo-google-fonts/nunito';
import { SessionProvider, useSession } from '../lib/session';
import { addNotificationTapListener, registerForPushNotifications } from '../lib/push';
import { getReminders } from '../lib/reminders';
import { syncMedAlarms } from '../lib/medAlarms';
import { PrimaryButton, SecondaryButton } from '../components/sticker';
import { colors, fonts } from '../constants/theme';

/**
 * Saves this device's push token on sign-in when permission is already
 * granted (it never prompts; see lib/push.ts), and routes notification taps.
 */
function PushBootstrap() {
  const { user, loading, profileComplete, householdOnly } = useSession();
  const uid = user?.uid ?? null;
  // A household member with no dog of their own can still open a booking.
  const ready = !loading && Boolean(uid) && (profileComplete || householdOnly);
  const readyRef = useRef(ready);
  const ownDogRef = useRef(profileComplete);
  const loadingRef = useRef(loading);
  const pendingRoute = useRef<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    void registerForPushNotifications(uid);
  }, [uid]);

  const flush = useCallback(() => {
    const route = pendingRoute.current;
    if (!route) return;
    pendingRoute.current = null;
    // Without a dog of their own, the booking screen is the only place to go.
    if (!ownDogRef.current && !route.startsWith('/business/')) return;
    // Wait a tick: on a cold start the root index screen redirects in the
    // same commit that makes us ready, and the tapped screen belongs on top
    // of wherever that lands.
    setTimeout(() => {
      if (route.startsWith('/(tabs)/')) router.navigate(route as Href);
      else router.push(route as Href);
    }, 0);
  }, []);

  useEffect(() => {
    readyRef.current = ready;
    loadingRef.current = loading;
    ownDogRef.current = profileComplete;
    if (ready) flush();
    // Signed out, or no finished profile: nothing a notification points at
    // is reachable, so drop it rather than jump there later.
    else if (!loading) pendingRoute.current = null;
  }, [flush, loading, profileComplete, ready]);

  useEffect(() => {
    return addNotificationTapListener((route) => {
      // The business's and founder's pages are on the website: open them at once, finished profile or not.
      if (route.startsWith('https://')) {
        Linking.openURL(route).catch(() => Alert.alert('Could not open link', 'Please try again in a moment.'));
        return;
      }
      if (readyRef.current) {
        pendingRoute.current = route;
        flush();
      } else if (loadingRef.current) {
        // Cold start: hold it until the session has loaded.
        pendingRoute.current = route;
      }
    });
  }, [flush]);

  return null;
}

/**
 * Brings this phone's medicine pings back in step at app start and whenever a
 * dog enters or leaves memorial mode, without anyone opening the reminders list.
 */
function MedAlarmBootstrap() {
  const { user, loading, profile, householdDogs } = useSession();
  const uid = loading ? null : user?.uid ?? null;
  // "dogId" or "dogId!" (memorial), as one string so the effect only reruns on a real change.
  const dogs = uid
    ? [
        ...(profile ? [{ dogId: uid, profile }] : []),
        ...householdDogs,
      ].map((d) => (d.profile.memorialSince ? `${d.dogId}!` : d.dogId)).join(',')
    : '';

  useEffect(() => {
    if (!dogs) return;
    for (const entry of dogs.split(',')) {
      const memorial = entry.endsWith('!');
      const dogId = memorial ? entry.slice(0, -1) : entry;
      (memorial ? Promise.resolve([]) : getReminders(dogId))
        .then((list) => syncMedAlarms(dogId, list))
        .catch(() => { /* offline: keep what's scheduled */ });
    }
  }, [dogs]);

  return null;
}

/** Shown over every screen while the signed-in account can't be loaded. */
function AccountLoadGate() {
  const { loadError, refreshSession, signOutUser } = useSession();
  const [retrying, setRetrying] = useState(false);
  if (!loadError) return null;

  async function retry() {
    setRetrying(true);
    try {
      await refreshSession();
    } catch (error) {
      console.warn('[Session] retry failed', error);
    } finally {
      setRetrying(false);
    }
  }

  return (
    <View style={styles.gate} accessibilityViewIsModal>
      <Text style={styles.gateTitle} accessibilityRole="header">We couldn’t load your account</Text>
      <Text style={styles.gateBody}>Check your connection and try again. Nothing has been changed.</Text>
      <PrimaryButton label={retrying ? 'Trying…' : 'Retry'} onPress={retry} disabled={retrying} />
      <SecondaryButton label="Sign out" onPress={() => { void signOutUser().then(() => router.replace('/welcome')); }} />
    </View>
  );
}

export default function RootLayout() {
  const stripePublishableKey = process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY;

  if (!stripePublishableKey) {
    throw new Error('Missing EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY for mobile Stripe initialization');
  }

  // Brand fonts shared with the web app: Chewy (display), Caveat (owner
  // handwriting) and Nunito (body).
  const [fontsLoaded] = useFonts({
    Chewy_400Regular,
    Caveat_700Bold,
    Nunito_400Regular,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Nunito_900Black,
  });

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sky }}>
        <ActivityIndicator color={colors.ink} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.sky }}>
      <StripeProvider publishableKey={stripePublishableKey}>
        <SessionProvider>
          <PushBootstrap />
          <MedAlarmBootstrap />
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.sky } }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="welcome" />
            <Stack.Screen name="onboarding" />
            <Stack.Screen name="household/index" />
            <Stack.Screen name="household/join" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen
              name="chat/[matchId]"
              options={{ presentation: 'card', animation: 'slide_from_right' }}
            />
            <Stack.Screen
              name="dogtype-reveal"
              options={{ presentation: 'modal', animation: 'fade' }}
            />
            <Stack.Screen name="fun/wanted" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="fun/snoot" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="fun/sticker-studio" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="fun/adventures" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="fun/barkle" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="fun/playroom" options={{ animation: 'slide_from_right' }} />
          </Stack>
          <AccountLoadGate />
        </SessionProvider>
      </StripeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  gate: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.sky, justifyContent: 'center', padding: 32, gap: 14 },
  gateTitle: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: colors.ink, textAlign: 'center' },
  gateBody: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.ink, textAlign: 'center' },
});
