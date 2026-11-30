// Mine: this member's live posts, and the neighbors' posts they answered.
// /pack/mine

import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, Paper, PaperButton, PinkButton, Slip, type } from '../../components/pack/kit';
import PostCard from '../../components/neighbarkhood/PostCard';
import { useSession } from '../../lib/session';
import { loadMine, markMineSeen, onPostChanged, trackPostChanges } from '../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { getBlockedUserIds } from '../../lib/blocks';
import { CITY_FEED_LIMITS, isPostLive } from '../../../shared/cityFeed';
import type { CityPost } from '../../../shared/cityFeed';

interface Loaded { own: CityPost[]; joined: CityPost[]; blocked: Set<string>; dogs: PackDayAttendee[] }

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack?view=feed');
}

export default function MineScreen() {
  const { user, loading: sessionLoading } = useSession();
  const uid = user?.uid;
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0); // a reload makes older reads stale

  const load = useCallback(async () => {
    if (!uid) return;
    const run = ++latest.current;
    setFailed(false);
    const saved = trackPostChanges();
    try {
      const blocked = await getBlockedUserIds(uid);
      // A new block hides its posts even if the reads below fail.
      if (run === latest.current) setData((d) => (d && [...blocked].some((id) => !d.blocked.has(id)) ? { ...d, blocked } : d));
      const mine = await loadMine(uid, blocked);
      const joined = mine.joined.map((j) => j.post);
      const dogs = await loadDogCards([...new Set([...mine.posts, ...joined].map((p) => p.authorUid))]);
      if (run === latest.current) setData({ own: saved.apply(mine.posts), joined: saved.apply(joined), blocked, dogs });
    } catch (error) {
      console.warn('Failed to load Mine:', error);
      if (run === latest.current) setFailed(true);
    } finally {
      saved.stop();
    }
  }, [uid]);

  // A deleted or blocked post leaves at once, even if the re-read fails.
  useEffect(() => onPostChanged((id, post) => {
    if (post) return;
    const drop = (posts: CityPost[]) => posts.filter((p) => p.id !== id);
    setData((d) => d && { ...d, own: drop(d.own), joined: drop(d.joined) });
  }), []);

  useFocusEffect(useCallback(() => {
    markMineSeen();
    void load();
  }, [load]));

  function card(post: CityPost, list: Loaded) {
    return (
      <PostCard
        key={post.id} post={post} uid={uid!} blocked={list.blocked}
        dog={list.dogs.find((d) => d.uid === post.authorUid)}
        onChanged={(updated) => {
          if (updated) {
            const swap = (posts: CityPost[]) => posts.map((p) => (p.id === updated.id ? updated : p));
            setData((d) => d && { ...d, own: swap(d.own), joined: swap(d.joined) });
          }
          // Re-read for a deleted or blocked post, or an answer that may be withdrawn.
          // An own post just closed stays on screen with its outcome until the next visit.
          if (!updated || updated.authorUid !== uid) void load();
        }}
      />
    );
  }

  let body;
  if (!sessionLoading && !uid) {
    body = (
      <View style={styles.center}>
        <Glyph name="paw" size={40} />
        <Heading size={24} style={styles.heading}>Sign in to see your posts</Heading>
        <PinkButton label="Sign in or sign up" onPress={() => router.replace('/welcome')} />
      </View>
    );
  } else if (!data && !failed) {
    body = <View style={styles.center}><ActivityIndicator color={colors.ink} size="large" /></View>;
  } else {
    const now = Date.now();
    body = (
      <ScrollView contentContainerStyle={styles.content}>
        {failed && (
          <Slip tone="error" style={styles.block}>
            <Text style={type.body}>We couldn’t load your posts. Check your connection and try again.</Text>
            <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} style={styles.retry} />
          </Slip>
        )}
        {data && (
          <>
            <View style={styles.section}>
              <Heading size={24}>Your posts</Heading>
              <Text style={type.soft}>
                {data.own.filter((p) => isPostLive(p, now) && !p.closedAtMs).length} of {CITY_FEED_LIMITS.maxLivePerAuthor} live posts
              </Text>
            </View>
            {data.own.length === 0
              ? <Paper style={styles.block}><Text style={type.soft}>Nothing posted yet.</Text></Paper>
              : data.own.map((p) => card(p, data))}
            <Heading size={24} style={styles.section}>You’re in</Heading>
            {data.joined.length === 0
              ? <Paper style={styles.block}><Text style={type.soft}>Answer a post and it shows up here.</Text></Paper>
              : data.joined.map((p) => card(p, data))}
          </>
        )}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader title="Mine" onBack={goBack} backLabel="Back to your neighbors" />
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  heading: { textAlign: 'center' },
  section: { marginBottom: 10 },
  block: { marginBottom: 14 },
  retry: { alignSelf: 'flex-start', marginTop: 10 },
});
