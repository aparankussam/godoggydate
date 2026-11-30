// One dog from Neighbarkhood, with a Woof that counts like a Discover right
// swipe. /pack/dog/[uid]. Mirrors web/app/app/pack/dog/[uid]/page.tsx.

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { colors } from '../../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, Paper, PaperButton, PinkButton, type } from '../../../components/pack/kit';
import { factsLine, FitSticker, LimitsBlock, playsLine, vaccinationLine } from '../../../components/discover/DiscoverBits';
import MatchModal, { type MatchReveal } from '../../../components/MatchModal';
import { useSession } from '../../../lib/session';
import { loadDogCard, woof, type DogCard } from '../../../lib/dogCard';
import { refreshDiscoverDog, type DiscoverDog } from '../../../lib/discover';
import { buildMatchReveal } from '../../../lib/matchReveal';
import { openReportSheet } from '../../../lib/reports';
import { getRenderablePhotos } from '../../../lib/photos';
import { resolveHeroIndex } from '../../../lib/coverPhoto';
import { trackEvent } from '../../../lib/analytics';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack?view=feed');
}

export default function DogCardScreen() {
  const params = useLocalSearchParams<{ uid?: string | string[] }>();
  const dogUid = (Array.isArray(params.uid) ? params.uid[0] : params.uid) ?? '';
  const { user, profile, loading: sessionLoading } = useSession();
  const uid = user?.uid;

  const [card, setCard] = useState<DogCard | null>(null); // null while loading
  const [failed, setFailed] = useState(false);
  const [woofing, setWoofing] = useState(false);
  const [match, setMatch] = useState<{ dog: DiscoverDog; reveal: MatchReveal | null } | null>(null);
  const woofingRef = useRef(false); // state alone lets a same-frame double tap through
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!uid || sessionLoading) return;
    const run = ++latest.current;
    setFailed(false);
    try {
      const next = await loadDogCard(uid, profile, dogUid);
      if (run === latest.current) setCard(next);
    } catch (error) {
      console.warn('Failed to load dog card:', error);
      if (run === latest.current) setFailed(true);
    }
  }, [uid, sessionLoading, profile, dogUid]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function sendWoof(dog: DiscoverDog) {
    if (!uid || woofingRef.current) return;
    woofingRef.current = true;
    setWoofing(true);
    try {
      const result = await woof(uid, dogUid);
      latest.current += 1; // a load still running may predate this Woof
      const state = result.isMatch ? 'matched' : 'woofed';
      setCard((c) => c && { ...c, state });
      if (result.isMatch && result.matchId) {
        // Re-read the other dog, so a changed vaccination answer isn't shown stale.
        const fresh = await refreshDiscoverDog(uid, profile, dog);
        trackEvent('match_created', { match_id: result.matchId, dog_id: fresh.id, compatibility_score: fresh.compat.score });
        const reveal = await buildMatchReveal(uid, profile, fresh.id, fresh.name);
        setMatch({ dog: fresh, reveal });
        void Haptics.notificationAsync(
          fresh.compat.quality === 'blocked'
            ? Haptics.NotificationFeedbackType.Warning
            : Haptics.NotificationFeedbackType.Success,
        );
      }
    } catch (error) {
      console.warn('Failed to Woof:', error);
      Alert.alert('Didn’t go through', 'Check your connection and try again.');
    } finally {
      woofingRef.current = false;
      setWoofing(false);
    }
  }

  const openChat = (matchId: string) => router.push({ pathname: '/chat/[matchId]', params: { matchId } });

  const dog = card?.dog;
  let body;
  if (!sessionLoading && !uid) {
    body = <Gate heading="Sign in to see this dog"><PinkButton label="Sign in or sign up" onPress={() => router.replace('/welcome')} /></Gate>;
  } else if (card && !dog) {
    body = <Gate heading="This profile isn’t available."><PaperButton label="Back" onPress={goBack} /></Gate>;
  } else if (card && dog) {
    body = (
      <>
        <ScrollView contentContainerStyle={styles.content}>
          <Photos dog={dog} />
          <Details card={card} dog={dog} />
        </ScrollView>
        {card.state !== 'own' && card.state !== 'memorial' && (
          <View style={styles.footer}>
            {card.state === 'woof' && <PinkButton label="Woof" icon="paw" busy={woofing} onPress={() => void sendWoof(dog)} />}
            {card.state === 'woofed' && (
              <>
                <PaperButton label="Woofed" selected disabled />
                <Text style={[type.strong, styles.centerText]} accessibilityLiveRegion="polite">If {dog.name} woofs back, you’ll match.</Text>
              </>
            )}
            {card.state === 'matched' && (
              <PaperButton label="Open chat" accessibilityLabel={`Open your chat with ${dog.name}`} onPress={() => openChat(card.matchId)} />
            )}
            {card.state === 'finish_profile' && (
              <>
                <Text style={[type.strong, styles.centerText]}>Finish your dog’s profile to Woof.</Text>
                <PaperButton label="Set up my dog" onPress={() => router.push('/(tabs)/profile')} />
              </>
            )}
          </View>
        )}
      </>
    );
  } else if (failed) {
    body = <Gate heading="We couldn’t load this dog."><PaperButton label="Try again" icon="refresh" onPress={() => void load()} /></Gate>;
  } else {
    body = <View style={styles.center}><ActivityIndicator color={colors.ink} size="large" /></View>;
  }

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader
        title={dog?.name ?? 'Dog'}
        onBack={goBack}
        right={dog && uid && card?.state !== 'own' ? (
          <Pressable
            style={styles.flag}
            accessibilityRole="button"
            accessibilityLabel="Report or block"
            onPress={() => openReportSheet(
              { reporterId: uid, targetUserId: dogUid, source: 'profile' },
              { name: `${dog.name}’s human`, onBlocked: goBack },
            )}
          >
            <Glyph name="flag" size={22} />
          </Pressable>
        ) : undefined}
      />
      {body}
      <MatchModal
        dog={match?.dog ?? null}
        matchId={match && card ? card.matchId : null}
        viewer={profile}
        reveal={match?.reveal ?? null}
        onSayHi={() => {
          setMatch(null);
          if (card) openChat(card.matchId);
        }}
        onKeepSwiping={() => setMatch(null)}
        keepLabel="Back to the dog"
      />
    </SafeAreaView>
  );
}

function Photos({ dog }: { dog: DiscoverDog }) {
  const width = useWindowDimensions().width - 36; // page padding, then the pager's own border
  const photos = getRenderablePhotos(dog.photos);
  const hero = resolveHeroIndex(dog) ?? 0;
  if (photos.length === 0) return null;
  return (
    <ScrollView
      horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={styles.pager}
      contentOffset={{ x: (hero < photos.length ? hero : 0) * width, y: 0 }}
    >
      {photos.map((uri, i) => (
        <Image
          key={`${i}:${uri}`} source={{ uri }} style={{ width, height: width }}
          accessible accessibilityLabel={`Photo ${i + 1} of ${photos.length} of ${dog.name}`}
        />
      ))}
    </ScrollView>
  );
}

function Details({ card, dog }: { card: DogCard; dog: DiscoverDog }) {
  const own = card.state === 'own';
  // Without a finished dog of your own there is nothing to fit against.
  const noFit = own || card.state === 'finish_profile';
  const plays = playsLine(dog);
  // With no words from the owner the tagline is the fit engine's line.
  const about = noFit && dog.tagline === dog.compat.microcopy ? '' : dog.tagline;
  return (
    <Paper style={styles.card}>
      <Heading size={28}>{dog.name}</Heading>
      <Text style={type.strong}>{factsLine(dog)}</Text>
      {!!plays && <Text style={type.soft}>{plays}</Text>}
      {!!about && <Text style={type.body}>{about}</Text>}
      {!own && (
        <>
          {!noFit && (
            <>
              <FitSticker compat={dog.compat} />
              <LimitsBlock compat={dog.compat} ownerName={dog.name} />
            </>
          )}
          <Text style={type.soft}>{vaccinationLine(dog)}</Text>
        </>
      )}
    </Paper>
  );
}

function Gate({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <View style={styles.center}>
      <Glyph name="paw" size={40} />
      <Heading size={24} style={styles.centerText}>{heading}</Heading>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  content: { padding: 16, paddingBottom: 24, gap: 14 },
  footer: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  centerText: { textAlign: 'center' },
  card: { gap: 10 },
  pager: { flexGrow: 0, borderRadius: 24, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.creamDark },
  flag: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: colors.ink,
    backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center',
  },
});
