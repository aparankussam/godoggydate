// One city post on its own screen, with the list of who answered. Opened from
// the Neighbarkhood lists and from a notification.

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors } from '../../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, PaperButton, PinkButton } from '../../../components/pack/kit';
import PostCard from '../../../components/neighbarkhood/PostCard';
import { useSession } from '../../../lib/session';
import { loadPost } from '../../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../../lib/packDay';
import { getBlockedUserIds } from '../../../lib/blocks';
import { isPostLive, POST_TEMPLATES } from '../../../../shared/cityFeed';
import type { CityPost } from '../../../../shared/cityFeed';

interface Loaded { post: CityPost; dog?: PackDayAttendee; blocked: Set<string> }

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack?view=feed');
}

export default function CityPostScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const postId = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const { user, loading: sessionLoading } = useSession();
  const uid = user?.uid;

  // undefined while loading, null when the post is gone.
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!uid) return;
    const run = ++latest.current;
    setFailed(false);
    try {
      const [blocked, post] = await Promise.all([getBlockedUserIds(uid), loadPost(postId)]);
      // loadPost filters neither expiry nor blocks.
      const shown = post && POST_TEMPLATES[post.template] && isPostLive(post, Date.now()) && !blocked.has(post.authorUid);
      const dog = shown ? (await loadDogCards([post.authorUid]))[0] : undefined;
      if (run === latest.current) setData(shown ? { post, dog, blocked } : null);
    } catch (error) {
      console.warn('Failed to load post:', error);
      if (run === latest.current) setFailed(true);
    }
  }, [uid, postId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const title = (data && POST_TEMPLATES[data.post.template].label) || 'Post';

  let body;
  if (!sessionLoading && !user) {
    body = <Gate heading="Sign in to see this post"><PinkButton label="Sign in or sign up" onPress={() => router.replace('/welcome')} /></Gate>;
  } else if (data === null) {
    body = <Gate heading="That post is gone."><PaperButton label="Back to your neighbors" onPress={() => router.replace('/(tabs)/pack?view=feed')} /></Gate>;
  } else if (data && uid) {
    // A failed refresh keeps what's already on screen.
    body = (
      <ScrollView contentContainerStyle={styles.content}>
        <PostCard
          key={data.post.id} post={data.post} dog={data.dog} blocked={data.blocked} uid={uid} showWho
          onChanged={(updated) => {
            if (updated) setData((d) => d && { ...d, post: updated });
            else void load();
          }}
        />
      </ScrollView>
    );
  } else if (failed) {
    body = <Gate heading="We couldn’t load this post"><PaperButton label="Try again" icon="refresh" onPress={() => void load()} /></Gate>;
  } else {
    body = <View style={styles.center}><ActivityIndicator color={colors.ink} size="large" /></View>;
  }

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader title={title} onBack={goBack} />
      {body}
    </SafeAreaView>
  );
}

function Gate({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <View style={styles.center}>
      <Glyph name="paw" size={40} />
      <Heading size={24} style={styles.heading}>{heading}</Heading>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  heading: { textAlign: 'center' },
});
