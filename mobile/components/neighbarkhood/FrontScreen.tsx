// The Neighbarkhood home: lost dogs, the category tiles, then every live post.
// Its header, collapsed bar and pinned "Bark" button belong to the tab
// (app/(tabs)/pack.tsx), which also owns the scrolling.

import { useCallback, useEffect, useState, type MutableRefObject } from 'react';
import { ActivityIndicator, Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '../../constants/theme';
import { Heading, Paper, PaperButton, Slip, type } from '../pack/kit';
import LostAlertCard from '../LostAlertCard';
import CategoryGrid, { newTotal } from './CategoryGrid';
import PostCard from './PostCard';
import { MorePosts, usePostPages } from './usePostPages';
import { loadCategoryCounts, loadLostAlerts, readSeen, type CityLostAlert } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { sortForList } from '../../../shared/cityFeed';
import type { CategoryCounts, PostTemplate } from '../../../shared/cityFeed';
import { placeCityKey } from '../../../shared/places';
import { useSession } from '../../lib/session';

interface Props {
  uid: string;
  city: string | undefined;
  reloadToken: number;
  sheetOpen: boolean;
  onCloseSheet: () => void;
  onNewTotal: (total: number) => void;
  /** Scrolls the list of posts to the top of the screen. */
  onShowList: () => void;
  /** Where the grid ends, measured from this screen's top. */
  onGridEnd: (y: number) => void;
  /** Filled with what the tab calls when its scroll nears the end. */
  loadMoreRef: MutableRefObject<(() => void) | null>;
}

export default function FrontScreen({
  uid, city, reloadToken, sheetOpen, onCloseSheet, onNewTotal, onShowList, onGridEnd, loadMoreRef,
}: Props) {
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [countsFailed, setCountsFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const state = useSession().profile?.state?.trim();
  // For the Sniff Spots tile's number of places.
  const cityKey = city && state ? placeCityKey(city, state) : undefined;
  const pages = usePostPages('all');
  const { list, load, loadMore, moreFailed, paged } = pages;
  // What the list was last asked for; a change reloads it even after "Show more".
  const [asked] = useState<{ key: string }>(() => ({ key: '' }));

  useFocusEffect(
    useCallback(() => {
      if (!city) return undefined;
      let active = true;
      setCountsFailed(false);
      void (async () => {
        try {
          const blocked = await getBlockedUserIds(uid);
          // On its own, so a failed count never hides a lost dog.
          void loadLostAlerts(city, blocked).then((alerts) => { if (active) setLost(alerts); });
          const next = await loadCategoryCounts(city, uid, await readSeen(), blocked, cityKey);
          if (active) setCounts(next);
        } catch (error) {
          console.warn('Failed to load Neighbarkhood:', error);
          if (active) setCountsFailed(true);
        }
      })();
      // Coming back from a post keeps the extra pages you had scrolled to.
      const key = `${city}.${reloadToken}.${retry}`;
      if (asked.key !== key || !paged.current) {
        asked.key = key;
        void load();
      }
      return () => { active = false; };
    }, [uid, city, cityKey, reloadToken, retry, load, asked, paged]),
  );

  // shortcut: every loaded post is mounted in the tab's one scroller; virtualize if a city outgrows a few pages
  useEffect(() => {
    loadMoreRef.current = () => { if (!moreFailed) void loadMore(); };
    return () => { loadMoreRef.current = null; };
  });

  const total = newTotal(counts);
  useEffect(() => onNewTotal(total), [total, onNewTotal]);

  if (!city) {
    return (
      <Slip tone="info">
        <Text style={type.body}>Add your city to your dog’s profile to see what’s happening nearby.</Text>
        <PaperButton label="Go to my dog’s profile" onPress={() => router.push('/(tabs)/profile')} />
      </Slip>
    );
  }

  function openType(to: PostTemplate | 'all') {
    onCloseSheet();
    // "All" is the list already below; it clears no badge.
    if (to === 'all') onShowList();
    else router.push({ pathname: '/pack/city/[type]', params: { type: to } });
  }

  const reload = () => setRetry((n) => n + 1);
  const failed = countsFailed || pages.failed;
  const posts = list ? sortForList('all', list.posts.filter((p) => !list.blocked.has(p.authorUid)), Date.now()) : [];

  return (
    <View>
      {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} compact />)}
      <View style={styles.block} onLayout={({ nativeEvent: { layout } }) => onGridEnd(layout.y + layout.height)}>
        <CategoryGrid counts={counts} onPress={openType} />
      </View>
      {failed && (
        <Slip tone="error" style={styles.block}>
          <Text style={type.body}>We couldn’t load your neighbors’ posts.</Text>
          <PaperButton small label="Try again" icon="refresh" onPress={reload} style={styles.retry} />
        </Slip>
      )}
      {list && posts.map((p) => (
        <PostCard
          key={p.id} post={p} uid={uid} blocked={list.blocked}
          dog={list.dogs.find((d) => d.uid === p.authorUid)}
          // A changed post arrives through onPostChanged.
          onChanged={(updated) => { if (!updated) reload(); }}
        />
      ))}
      {!list && !failed && <ActivityIndicator color={colors.ink} size="large" style={styles.block} />}
      {list && posts.length === 0 && !list.cursor && (
        <Paper style={styles.empty}>
          <Text style={type.soft}>Nothing here right now.</Text>
          <PaperButton small label="Check again" icon="refresh" onPress={reload} />
        </Paper>
      )}
      <MorePosts pages={pages} />

      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={onCloseSheet}>
        <View style={styles.sheetScreen} accessibilityViewIsModal>
          <Pressable style={styles.backdrop} onPress={onCloseSheet} accessibilityRole="button" accessibilityLabel="Close categories" />
          <SafeAreaView style={styles.sheet}>
            <ScrollView bounces={false} contentContainerStyle={styles.sheetContent}>
              <View style={styles.sheetTop}>
                <Heading size={22}>Categories</Heading>
                <PaperButton small label="Close" onPress={onCloseSheet} />
              </View>
              <CategoryGrid counts={counts} onPress={openType} />
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 14 },
  retry: { alignSelf: 'flex-start', marginTop: 10 },
  empty: { gap: 10 },
  sheetScreen: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  backdrop: { flex: 1 },
  sheet: { maxHeight: '85%', backgroundColor: colors.sky, borderTopWidth: 2, borderColor: colors.ink, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  sheetContent: { padding: 16 },
  sheetTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
});
