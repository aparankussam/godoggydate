// One Neighbarkhood category (or all of them) as a paged list, with that type's
// post form. /pack/city/{PostTemplate | 'all'}.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors } from '../../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, Paper, PaperButton, PinkButton, Slip, type } from '../../../components/pack/kit';
import PostCard from '../../../components/neighbarkhood/PostCard';
import Composer from '../../../components/neighbarkhood/Composer';
import LostAlertCard from '../../../components/LostAlertCard';
import { useSession } from '../../../lib/session';
import {
  loadLostAlerts, loadPostsPage, markCategorySeen, onPostChanged, trackPostChanges, type CityLostAlert,
} from '../../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../../lib/packDay';
import { getBlockedUserIds } from '../../../lib/blocks';
import { applyPostChanges, POST_TEMPLATE_KEYS, POST_TEMPLATES, sortForList } from '../../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../../shared/cityFeed';

interface List { posts: CityPost[]; cursor: unknown | null; blocked: Set<string>; dogs: PackDayAttendee[] }

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack?view=feed');
}

export default function CityCategoryScreen() {
  const params = useLocalSearchParams<{ type?: string | string[] }>();
  const raw = (Array.isArray(params.type) ? params.type[0] : params.type) ?? '';
  const template = POST_TEMPLATE_KEYS.find((k) => k === raw);
  // The type arrives from links, so anything unknown goes to the front screen.
  if (!template && raw !== 'all') return <Redirect href="/(tabs)/pack?view=feed" />;
  return <CategoryList key={raw} template={template} />;
}

function CategoryList({ template }: { template?: PostTemplate }) {
  const { user, profile, profileComplete, loading: sessionLoading } = useSession();
  const uid = user?.uid;
  const city = profile?.city?.trim();
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [composing, setComposing] = useState(false);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const latest = useRef(0); // a reload makes older reads stale
  const busy = useRef(false); // no next page while any read is running

  useEffect(() => {
    (template ? [template] : POST_TEMPLATE_KEYS).forEach(markCategorySeen);
  }, [template]);

  const load = useCallback(async () => {
    if (!uid || !city) return;
    const run = ++latest.current;
    busy.current = true;
    setFailed(false);
    setMoreFailed(false);
    setLoadingMore(false);
    const saved = trackPostChanges();
    try {
      const blocked = await getBlockedUserIds(uid);
      const page = await loadPostsPage({ city, template, blocked });
      const dogs = await loadDogCards([...new Set(page.posts.map((p) => p.authorUid))]);
      if (run === latest.current) setList({ ...page, posts: saved.apply(page.posts), blocked, dogs });
    } catch (error) {
      console.warn('Failed to load posts:', error);
      if (run === latest.current) setFailed(true);
    } finally {
      saved.stop();
      if (run === latest.current) {
        busy.current = false;
        setRefreshing(false);
      }
    }
  }, [uid, city, template]);

  useEffect(() => { void load(); }, [load]);

  // A post changed here or on its own screen.
  useEffect(() => onPostChanged((id, post) => {
    setList((l) => l && { ...l, posts: applyPostChanges(l.posts, new Map([[id, post]])) });
  }), []);

  // A member blocked on a post screen is hidden here too, on the way back.
  useFocusEffect(useCallback(() => {
    if (!uid) return;
    void getBlockedUserIds(uid).then((blocked) => {
      setList((l) => (l && [...blocked].some((id) => !l.blocked.has(id)) ? { ...l, blocked } : l));
    }).catch((error) => console.warn('Failed to load blocks:', error));
  }, [uid]));

  // On focus, so an alert marked found is gone when you come back from it.
  const loadLost = useCallback(async () => {
    if (template !== 'found_dog' || !uid || !city) return;
    const alerts = await loadLostAlerts(city, await getBlockedUserIds(uid));
    setLost(alerts.filter((a) => a.data.status !== 'found'));
  }, [uid, city, template]);
  useFocusEffect(useCallback(() => { void loadLost(); }, [loadLost]));

  function reload() {
    void load();
    void loadLost();
  }

  async function loadMore() {
    if (!city || !list?.cursor || busy.current) return;
    const run = latest.current;
    busy.current = true;
    setLoadingMore(true);
    setMoreFailed(false);
    const saved = trackPostChanges();
    try {
      const page = await loadPostsPage({ city, template, blocked: list.blocked, cursor: list.cursor });
      const known = new Set(list.dogs.map((d) => d.uid));
      const dogs = await loadDogCards([...new Set(page.posts.map((p) => p.authorUid))].filter((id) => !known.has(id)));
      if (run === latest.current) {
        const posts = saved.apply(page.posts);
        setList((l) => l && { ...l, posts: [...l.posts, ...posts], cursor: page.cursor, dogs: [...l.dogs, ...dogs] });
      }
    } catch (error) {
      console.warn('Failed to load more posts:', error);
      if (run === latest.current) setMoreFailed(true);
    } finally {
      saved.stop();
      if (run === latest.current) {
        busy.current = false;
        setLoadingMore(false);
      }
    }
  }

  let body: ReactNode;
  if (sessionLoading) {
    body = <Spinner />;
  } else if (!uid) {
    body = <Gate heading="Sign in to see your neighbors"><PinkButton label="Sign in or sign up" onPress={() => router.replace('/welcome')} /></Gate>;
  } else if (!city) {
    body = <Gate heading="Add your city to your dog’s profile to see what’s happening nearby."><PaperButton label="Go to my dog’s profile" onPress={() => router.push('/(tabs)/profile')} /></Gate>;
  } else if (composing) {
    body = (
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Composer template={template} onCancel={() => setComposing(false)} onPosted={() => { setComposing(false); reload(); }} />
      </ScrollView>
    );
  } else {
    const retryError = (
      <Slip tone="error" style={styles.block}>
        <Text style={type.body}>We couldn’t load these posts. Check your connection and try again.</Text>
        <PaperButton small label="Try again" icon="refresh" onPress={reload} style={styles.retry} />
      </Slip>
    );
    body = (
      <>
        <FlatList
          // shortcut: sorted across loaded pages only; fine while a category holds a few dozen live posts
          data={list ? sortForList(template ?? 'all', list.posts, Date.now()) : []}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); reload(); }} tintColor={colors.ink} />}
          onEndReached={() => { if (!moreFailed) void loadMore(); }}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={
            <>
              {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} />)}
              {failed && retryError}
            </>
          }
          renderItem={({ item }) => (list ? (
            <PostCard
              post={item} uid={uid} blocked={list.blocked}
              dog={list.dogs.find((d) => d.uid === item.authorUid)}
              // A changed post arrives through onPostChanged.
              onChanged={(updated) => { if (!updated) reload(); }}
            />
          ) : null)}
          ListEmptyComponent={
            list ? (
              <Paper style={styles.empty}>
                <Text style={type.soft}>Nothing here right now.</Text>
                <PaperButton small label="Check again" icon="refresh" onPress={reload} />
              </Paper>
            ) : failed ? null : <ActivityIndicator color={colors.ink} size="large" style={styles.block} />
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color={colors.ink} style={styles.block} />
              : list?.cursor ? (
                <>
                  {moreFailed && <Slip tone="error" style={styles.block}>We couldn’t load more posts.</Slip>}
                  <PaperButton small label={moreFailed ? 'Try again' : 'Show more'} onPress={() => void loadMore()} />
                </>
              ) : null
          }
        />
        {template && (
          <View style={styles.footer}>
            {profileComplete
              ? <PinkButton label="Post here" icon="plus" accessibilityLabel={`Post to ${POST_TEMPLATES[template].label}`} onPress={() => setComposing(true)} />
              : <Text style={type.body}>Finish your dog’s profile to post to your neighbors.</Text>}
          </View>
        )}
      </>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader
        title={template ? POST_TEMPLATES[template].label : 'All posts'}
        onBack={composing ? () => setComposing(false) : goBack}
        backLabel={composing ? 'Back to the list' : 'Back to your neighbors'}
      />
      {body}
    </SafeAreaView>
  );
}

function Spinner() {
  return <View style={styles.center}><ActivityIndicator color={colors.ink} size="large" /></View>;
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
  block: { marginBottom: 14 },
  retry: { alignSelf: 'flex-start', marginTop: 10 },
  empty: { gap: 10 },
  footer: { paddingHorizontal: 16, paddingVertical: 8 },
});
