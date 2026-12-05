// One city post on its own screen, with who answered and the replies. Opened
// from the Neighbarkhood lists and from a notification.

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors } from '../../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, PaperButton, PinkButton } from '../../../components/pack/kit';
import PostCard from '../../../components/neighbarkhood/PostCard';
import Replies from '../../../components/neighbarkhood/Replies';
import { useSession } from '../../../lib/session';
import { loadPost } from '../../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../../lib/packDay';
import { getBlockedUserIds } from '../../../lib/blocks';
import { useKeyboardScroll } from '../../../lib/keyboards';
import { asPastView, canSeePost, isOpenPost, isNeighbarkhoodPost, POST_TEMPLATES } from '../../../../shared/cityFeed';
import type { CityPost } from '../../../../shared/cityFeed';

interface Loaded { post: CityPost; dog?: PackDayAttendee; blocked: Set<string> }

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack?view=feed');
}

export default function CityPostScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const postId = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const { user, profileComplete, loading: sessionLoading } = useSession();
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
      // Links to old recommendation requests open Sniff Spots.
      if (post && !isNeighbarkhoodPost(post)) { router.replace('/(tabs)/pack?view=spots'); return; }
      // loadPost filters neither expiry nor blocks.
      const shown = post && POST_TEMPLATES[post.template] && canSeePost(post, uid, Date.now()) && !blocked.has(post.authorUid);
      const dog = shown ? (await loadDogCards([post.authorUid]))[0] : undefined;
      if (run === latest.current) setData(shown ? { post, dog, blocked } : null);
    } catch (error) {
      console.warn('Failed to load post:', error);
      if (run === latest.current) setFailed(true);
    }
  }, [uid, postId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // The reply box is the only text field here and sits last, with Send under it.
  const { ref: scrollRef, scrollProps } = useKeyboardScroll('end');

  const title = (data && POST_TEMPLATES[data.post.template].label) || 'Post';

  let body;
  if (!sessionLoading && !user) {
    body = <Gate heading="Sign in to see this post"><PinkButton label="Sign in or sign up" onPress={() => router.replace('/welcome')} /></Gate>;
  } else if (data === null) {
    body = <Gate heading="That post is gone."><PaperButton label="Back to your neighbors" onPress={() => router.replace('/(tabs)/pack?view=feed')} /></Gate>;
  } else if (data && uid) {
    // A failed refresh keeps what's already on screen.
    body = (
      <ScrollView ref={scrollRef} {...scrollProps} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <PostCard
          key={data.post.id} post={isOpenPost(data.post, Date.now()) ? data.post : asPastView(data.post)} dog={data.dog} blocked={data.blocked} uid={uid} showWho
          onChanged={(updated) => {
            if (updated) setData((d) => d && { ...d, post: updated });
            void load(); // replaces a running load, which may predate this change or a new block
          }}
        />
        <Replies
          key={`replies-${data.post.id}`} post={data.post} blocked={data.blocked} uid={uid} canReply={profileComplete}
          onChanged={(updated) => {
            if (updated === null) setData(null);
            else if (updated) setData((d) => d && { ...d, post: updated });
            void load(); // the post may have ended, or a replier may now be blocked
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
