// mobile/app/(tabs)/playroom.tsx
// The Playroom tab: today's Barkle at the top, then three boxes. "Zoomies" is
// everything you play (Snoot Boop and the AI games that talk back), "Treat Lab"
// is the keepsakes you make and share (posters, cards, plaques, letters), and
// "Adventures" is real-world quests that stamp only with a photo. Every toy
// opens its own screen (app/fun/*) instead of expanding in place here.

import { Image, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Gingham, Glyph, Heading, PinkButton } from '../../components/pack/kit';
import { useSession } from '../../lib/session';
import { useTourScroll } from '../../lib/tourTargets';
import { trackEvent } from '../../lib/analytics';
import { getHeroPhoto } from '../../lib/photos';
import { resolveHeroIndex } from '../../lib/coverPhoto';
import { usePlayroomGlimpses } from '../../lib/playroomGlimpses';
import ZoomieCard from '../../components/playroom/ZoomieCard';
import ToyBox from '../../components/playroom/ToyBox';
import TodayCard from '../../components/playroom/TodayCard';
import { CHARMS, todaysPick, useCharms, type Charm } from '../../lib/charms';
import { shouldShowDiptych } from '../../components/DiptychSection';

export default function PlayroomTab() {
  const { user, profile } = useSession();
  const g = usePlayroomGlimpses(user?.uid, profile ?? null);
  const { earned, earn, go } = useCharms(user?.uid);
  const tourScroll = useTourScroll('playroom');

  const pickCharm = (charm: Charm) => {
    trackEvent('playroom_card_open', { feature: charm.id, via: 'today' });
    go(charm);
  };

  if (!profile || !user) {
    return (
      <SafeAreaView style={styles.container}>
        <Gingham />
        <View style={styles.empty}>
          <View style={styles.emptyIcon}><Glyph name="paw" size={40} /></View>
          <Text style={styles.emptyText}>Set up your dog&apos;s Pupfile first. The Playroom is built from it.</Text>
          <PinkButton label="Go to Pupfile" onPress={() => router.replace('/(tabs)/profile')} style={styles.emptyButton} />
        </View>
      </SafeAreaView>
    );
  }

  const name = profile.name?.trim() || 'your dog';
  const photo = getHeroPhoto(profile.photos, resolveHeroIndex(profile));
  const thumb = photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} /> : undefined;
  const open = (feature: string, route: Href) => () => {
    trackEvent('playroom_card_open', { feature });
    void earn(feature);
    router.push(route);
  };
  const stamp = g.stampTotal > 0 ? `${g.stamped} of ${g.stampTotal} stamped` : 'A bucket list of real-world quests';
  const streakLine =
    g.streak.current > 0
      ? `${g.streak.current}-day streak${g.streak.best > g.streak.current ? ` · best ${g.streak.best}` : ''}`
      : g.streak.yesterdaySolved === false
        ? 'Yesterday got away from you. Start a new streak today.'
        : 'Guess the dog in six tries';

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <ScrollView {...tourScroll} contentContainerStyle={styles.content}>
        <Heading size={32}>Playroom</Heading>

        <TodayCard
          dogName={name}
          photo={photo}
          streakLine={streakLine}
          onPlayBarkle={() => { trackEvent('fun_open', { feature: 'barkle' }); void earn('barkle'); router.push('/fun/barkle'); }}
          pick={todaysPick(earned)}
          onTryPick={pickCharm}
          onPlayAgain={() => {
            const tried = CHARMS.filter((c) => c.id !== 'barkle' && earned.includes(c.id));
            if (tried.length > 0) pickCharm(tried[Math.floor(Math.random() * tried.length)]);
          }}
          earned={earned}
        />

        <ToyBox title="Zoomies" tourTarget="play-zoomies" icon="tennis-ball" tint={colors.goldLight} layout="grid">
          <ZoomieCard
            label="Snoot Boop"
            glyph="gesture-tap"
            glimpse={g.boops > 0 ? `${g.boops} ${g.boops === 1 ? 'boop' : 'boops'}${g.nextStickerAt ? ` · next sticker at ${g.nextStickerAt}` : ''}` : `Boop ${name}'s snoot to earn stickers`}
            isNew={!earned.includes('snoot')}
            onPress={open('snoot', '/fun/snoot')}
          />
          <ZoomieCard label={`Roast ${name}`} glyph="fire" glimpse="A kind-hearted roast from their real profile" isNew={!earned.includes('roast')} onPress={open('roast', '/fun/roast')} />
          <ZoomieCard label={`Texts from ${name}`} glyph="message-text" glimpse="A thread of texts to you, in their voice" isNew={!earned.includes('texts')} onPress={open('texts', '/fun/texts')} />
          <ZoomieCard label="Dog quiz" glyph="help-circle" glimpse="Pass the phone: how well do friends know them?" isNew={!earned.includes('quiz')} onPress={open('quiz', '/fun/quiz')} />
          <ZoomieCard label="Notes-App Apology" glyph="note-text" glimpse={`The apology ${name} would type`} isNew={!earned.includes('apology')} onPress={open('apology', '/fun/apology')} />
          <ZoomieCard label="My Human Review" glyph="star" glimpse={`${name} reviews you`} isNew={!earned.includes('review')} onPress={open('review', '/fun/review')} />
          <ZoomieCard label="Excuse Note" glyph="note-edit" glimpse="A “my dog ate it” note, made to share" isNew={!earned.includes('excuse')} onPress={open('excuse', '/fun/excuse')} />
        </ToyBox>

        <ToyBox title="Treat Lab" tourTarget="play-treats" icon="bone" tint={colors.kraft} layout="grid">
          <ZoomieCard label="Wanted Poster" glyph="card-account-details-star" thumb={thumb} glimpse={`Make ${name} a wanted poster`} isNew={!earned.includes('wanted')} onPress={open('wanted', '/fun/wanted')} />
          <ZoomieCard label="Trading card" glyph="card-account-details-star" thumb={thumb} glimpse={`Share ${name}’s card and public page`} isNew={!earned.includes('card')} onPress={open('card', '/(tabs)/profile?share=1')} />
          <ZoomieCard label="Employee of the Month" glyph="medal" glimpse="A plaque for the office dog" isNew={!earned.includes('plaque')} onPress={open('plaque', '/fun/plaque')} />
          <ZoomieCard label="Life stage" glyph="cake-variant" glimpse={`Where ${name} is in life, and what this stage needs`} isNew={!earned.includes('lifestage')} onPress={open('lifestage', '/fun/lifestage')} />
          <ZoomieCard
            label="Sticker Studio"
            glyph="sticker-emoji"
            glimpse={g.stickers > 0 ? `${g.stickers} sticker${g.stickers === 1 ? '' : 's'} earned` : 'Earn stickers by booping, then stick them on photos'}
            isNew={!earned.includes('sticker-studio')}
            onPress={open('sticker-studio', '/fun/sticker-studio')}
          />
          <ZoomieCard
            label={`A letter from ${name}`}
            glyph="email-outline"
            glimpse={g.letterLine}
            isNew={!earned.includes('letter')}
            onPress={open('letter', '/fun/letter')}
          />
          {shouldShowDiptych(profile) && (
            <ZoomieCard label="National Dog Day" glyph="image-multiple" glimpse="Then and now, side by side" onPress={open('dogday', '/fun/dogday')} />
          )}
        </ToyBox>

        <ToyBox title="Adventures" icon="map" tint={colors.note} layout="grid">
          <ZoomieCard label="Adventure Passport" glyph="map-marker-path" glimpse={`${stamp}. Do it for real, add a photo, and it stamps.`} isNew={!earned.includes('adventures')} onPress={open('adventures', '/fun/adventures')} />
        </ToyBox>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink, textAlign: 'center', lineHeight: 21 },
  emptyButton: { marginTop: 8, alignSelf: 'stretch' },
});
