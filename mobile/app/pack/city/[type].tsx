// One Neighbarkhood category (or all of them) as a paged list, with that type's
// post form. Sniff Spots lists the city's places above its requests.
// /pack/city/{PostTemplate | 'all'}.

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors } from '../../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, Paper, PaperButton, PinkButton, Slip, type } from '../../../components/pack/kit';
import PostCard from '../../../components/neighbarkhood/PostCard';
import Composer from '../../../components/neighbarkhood/Composer';
import SniffSpots from '../../../components/neighbarkhood/SniffSpots';
import LostAlertCard from '../../../components/LostAlertCard';
import { MorePosts, usePostPages } from '../../../components/neighbarkhood/usePostPages';
import { useSession } from '../../../lib/session';
import { loadLostAlerts, markCategorySeen, type CityLostAlert } from '../../../lib/cityFeed';
import { getBlockedUserIds } from '../../../lib/blocks';
import { useKeyboardScroll } from '../../../lib/keyboards';
import {
  POST_TEMPLATE_KEYS, POST_TEMPLATES, SITTER_SWAP_LABELS, sortForList, walkGroup,
} from '../../../../shared/cityFeed';
import type { CityPost, PostTemplate } from '../../../../shared/cityFeed';

/** The categories that list under headings, with their order. */
const GROUPS: Partial<Record<PostTemplate, { order: string[]; of: (post: CityPost, nowMs: number) => string }>> = {
  walk_buddy: { order: ['Today', 'Tomorrow', 'This week'], of: walkGroup },
  sitter_swap: {
    order: [SITTER_SWAP_LABELS.need, SITTER_SWAP_LABELS.offer],
    // Posts from before the choice existed list as needing a sitter.
    of: (post) => SITTER_SWAP_LABELS[post.swap === 'offer' ? 'offer' : 'need'],
  },
};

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
  const pages = usePostPages(template ?? 'all');
  const { list, failed, moreFailed, refreshing, setRefreshing, load, loadMore } = pages;
  const [composing, setComposing] = useState(false);
  const formScroll = useKeyboardScroll('focused');
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [reloads, setReloads] = useState(0); // for the places above Sniff Spots' posts

  // Opening one category clears its badge; "all" clears none.
  useEffect(() => { if (template) markCategorySeen(template); }, [template]);

  useEffect(() => { void load(); }, [load]);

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
    setReloads((n) => n + 1);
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
      <ScrollView ref={formScroll.ref} {...formScroll.scrollProps} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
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
    const spots = template === 'recommend';
    const group = template && GROUPS[template];
    const now = Date.now();
    // Blocked authors are left out here too, so no heading stands over nothing.
    const posts = list
      ? sortForList(template ?? 'all', list.posts.filter((p) => !list.blocked.has(p.authorUid)), now)
      : [];
    // A stable sort: the list's order holds inside each group.
    if (group) posts.sort((a, b) => group.order.indexOf(group.of(a, now)) - group.order.indexOf(group.of(b, now)));
    body = (
      <>
        <FlatList
          // shortcut: sorted across loaded pages only; fine while a category holds a few dozen live posts
          data={posts}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); reload(); }} tintColor={colors.ink} />}
          onEndReached={() => { if (!moreFailed) void loadMore(); }}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={
            <>
              {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} />)}
              {spots && <SniffSpots uid={uid} reloadToken={reloads} />}
              {failed && retryError}
            </>
          }
          renderItem={({ item, index }) => {
            if (!list) return null;
            const heading = group?.of(item, now);
            return (
              <>
                {!!heading && (index === 0 || group?.of(posts[index - 1], now) !== heading) && (
                  <Heading size={22} style={styles.block}>{heading}</Heading>
                )}
                <PostCard
                  post={item} uid={uid} blocked={list.blocked}
                  dog={list.dogs.find((d) => d.uid === item.authorUid)}
                  // A changed post arrives through onPostChanged.
                  onChanged={(updated) => { if (!updated) reload(); }}
                />
              </>
            );
          }}
          ListEmptyComponent={
            list ? (
              <Paper style={styles.empty}>
                <Text style={type.soft}>{spots ? 'Nobody’s asking right now.' : 'Nothing here right now.'}</Text>
                <PaperButton small label="Check again" icon="refresh" onPress={reload} />
              </Paper>
            ) : failed ? null : <ActivityIndicator color={colors.ink} size="large" style={styles.block} />
          }
          ListFooterComponent={<MorePosts pages={pages} />}
        />
        {template && (
          <View style={styles.footer}>
            {/* Asking for a spot has a lighter gate than posting; the server explains a refusal. */}
            {spots ? <PinkButton label="Ask neighbors for a spot" onPress={() => setComposing(true)} />
              : profileComplete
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
