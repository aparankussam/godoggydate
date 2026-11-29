// mobile/components/playroom/ToyScreen.tsx
// Shared shell for a Playroom toy that opens its own screen instead of
// expanding in place: a back header, the usual "no profile yet" gate, the toy
// itself, then the "next toy" hand-off. Every toy screen under app/fun/* is a
// thin wrapper around this. Mirrors web/components/playroom/ToyScreen.tsx.

import type { ReactNode } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Gingham, BackHeader, Glyph, PinkButton } from '../pack/kit';
import { useSession } from '../../lib/session';
import NextToy from './NextToy';
import type { SavedDogProfile } from '../../lib/profile';

export default function ToyScreen({
  title,
  current,
  children,
}: {
  title: string;
  /** The charm id, for the "next toy" hand-off at the bottom. */
  current: string;
  children: (profile: SavedDogProfile, uid: string) => ReactNode;
}) {
  const { user, profile } = useSession();

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader title={title} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        {profile && user ? (
          <>
            {children(profile, user.uid)}
            <NextToy current={current} />
          </>
        ) : (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Glyph name="paw" size={40} /></View>
            <Text style={styles.emptyText}>Set up your dog&apos;s Pupfile first. The Playroom is built from it.</Text>
            <PinkButton label="Go to Pupfile" onPress={() => router.replace('/(tabs)/profile')} style={styles.stretch} />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  empty: { alignItems: 'center', gap: 12, paddingTop: 60, paddingHorizontal: 16 },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink, textAlign: 'center', lineHeight: 21 },
  stretch: { alignSelf: 'stretch' },
});
