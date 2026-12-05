// The Neighbarkhood home: lost dogs, the tiles, then the feed filtered to the
// selected tile. Its header, collapsed bar and pinned "Bark" button belong to the
// tab (app/(tabs)/pack.tsx), which also owns the scrolling and the filter.

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { colors } from '../../constants/theme';
import { Heading, PaperButton, Slip, type } from '../pack/kit';
import LostAlertCard from '../LostAlertCard';
import CategoryGrid from './CategoryGrid';
import FilterFeed from './FilterFeed';
import MyBarks from './MyBarks';
import { loadCategoryCounts, loadLostAlerts, markCategorySeen, readSeen, type CityLostAlert } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { filterTitle, gridNewTotal } from '../../../shared/cityFeed';
import type { CategoryCounts, FeedFilter, PostTemplate } from '../../../shared/cityFeed';
import { liveArrivals } from '../../../shared/postCards';

// Lost-dog alerts already seen this app session, per member and city: each buzzes
// once at most, and what the first load finds is already showing.
const seenAlerts = new Map<string, Set<string>>();

/** One light tap when a new lost dog turns up while the member is here. */
function buzzForArrivals(key: string, alerts: CityLostAlert[]) {
  const known = seenAlerts.get(key) ?? null;
  const lostIds = alerts.filter((a) => a.data.status !== 'found').map((a) => a.id);
  if (liveArrivals(known, lostIds).length) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  seenAlerts.set(key, new Set([...(known ?? []), ...alerts.map((a) => a.id)]));
}

interface Props {
  uid: string;
  city: string | undefined;
  filter: FeedFilter;
  onFilter: (filter: FeedFilter) => void;
  reloadToken: number;
  /** The number on the My Barks tile. */
  barksNew: number;
  sheetOpen: boolean;
  onCloseSheet: () => void;
  onNewTotal: (total: number) => void;
  /** Scrolls the list of posts to the top of the screen. */
  onShowList: () => void;
  /** Where the grid ends, measured from this screen's top. */
  onGridEnd: (y: number) => void;
  /** Filled with what the tab calls when its scroll nears the end. */
  loadMoreRef: MutableRefObject<(() => void) | null>;
  /** Opens the post form on a type; without it (an unfinished profile) none is offered. */
  onPost?: (template: PostTemplate) => void;
}

/** The counts with one type's tile read: no badge. */
function withRead(counts: CategoryCounts, type: FeedFilter): CategoryCounts {
  if (type === 'all' || type === 'mine') return counts;
  return { ...counts, byTemplate: { ...counts.byTemplate, [type]: { ...counts.byTemplate[type], newCount: 0 } } };
}

export default function FrontScreen({
  uid, city, filter, onFilter, reloadToken, barksNew, sheetOpen, onCloseSheet, onNewTotal, onShowList, onGridEnd,
  loadMoreRef, onPost,
}: Props) {
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [countsFailed, setCountsFailed] = useState(false);
  // The filter on screen when a slower counts read lands.
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const [retry, setRetry] = useState(0);
  // Keeps the scroll position while the next filter's posts are read.
  const { height } = useWindowDimensions();

  useFocusEffect(
    useCallback(() => {
      if (!city) return undefined;
      let active = true;
      setCountsFailed(false);
      void (async () => {
        try {
          const blocked = await getBlockedUserIds(uid);
          // On its own, so a failed count never hides a lost dog.
          let unread = false;
          void loadLostAlerts(city, blocked, Date.now(), () => { unread = true; }).then((alerts) => {
            if (!active) return;
            setLost(alerts);
            if (!unread) buzzForArrivals(`${uid}.${city}`, alerts);
          });
          const next = await loadCategoryCounts(city, uid, await readSeen(), blocked);
          if (active) setCounts(withRead(next, filterRef.current));
        } catch (error) {
          console.warn('Failed to load Neighbarkhood:', error);
          if (active) setCountsFailed(true);
        }
      })();
      return () => { active = false; };
    }, [uid, city, reloadToken, retry]),
  );

  /** Looking at a type's posts clears its tile's badge. */
  const clearBadge = useCallback((type: FeedFilter) => {
    if (type === 'all' || type === 'mine') return;
    markCategorySeen(type);
    setCounts((c) => c && withRead(c, type));
  }, []);
  // Also for a filter chosen by a link.
  useEffect(() => clearBadge(filter), [filter, clearBadge]);

  const total = gridNewTotal(counts);
  useEffect(() => onNewTotal(total), [total, onNewTotal]);

  if (!city) {
    return (
      <>
        <Slip tone="info" style={styles.block}>
          <Text style={type.body}>Add your city to your dog’s profile to see what’s happening nearby.</Text>
          <PaperButton label="Go to my dog’s profile" onPress={() => router.push('/(tabs)/profile')} />
        </Slip>
        {/* Your own posts and chats need no city. */}
        {filter === 'mine' && <MyBarks uid={uid} reloadToken={reloadToken} />}
      </>
    );
  }

  function select(next: FeedFilter) {
    clearBadge(next);
    onFilter(next);
  }

  return (
    <View>
      {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} compact={filter !== 'found_dog'} />)}
      <View style={styles.block} onLayout={({ nativeEvent: { layout } }) => onGridEnd(layout.y + layout.height)}>
        <CategoryGrid counts={counts} selected={filter} barksNew={barksNew} onPress={select} />
      </View>
      {countsFailed && (
        <Slip tone="error" style={styles.block}>
          <Text style={type.body}>We couldn’t load what’s new.</Text>
          <PaperButton small label="Try again" icon="refresh" onPress={() => setRetry((n) => n + 1)} style={styles.retry} />
        </Slip>
      )}
      <View style={{ minHeight: height }}>
        <Heading size={24} style={styles.block}>{filterTitle(filter)}</Heading>
        {filter === 'mine' ? <MyBarks uid={uid} reloadToken={reloadToken + retry} /> : (
          <FilterFeed
            key={`${uid}.${city}.${filter}`} filter={filter} uid={uid} city={city}
            reloadToken={reloadToken + retry} loadMoreRef={loadMoreRef} onPost={onPost}
          />
        )}
      </View>

      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={onCloseSheet}>
        <View style={styles.sheetScreen} accessibilityViewIsModal>
          <Pressable style={styles.backdrop} onPress={onCloseSheet} accessibilityRole="button" accessibilityLabel="Close categories" />
          <SafeAreaView style={styles.sheet}>
            <ScrollView bounces={false} contentContainerStyle={styles.sheetContent}>
              <View style={styles.sheetTop}>
                <Heading size={22}>Categories</Heading>
                <PaperButton small label="Close" onPress={onCloseSheet} />
              </View>
              <CategoryGrid
                counts={counts} selected={filter} barksNew={barksNew}
                onPress={(next) => { onCloseSheet(); select(next); onShowList(); }}
              />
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
  sheetScreen: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  backdrop: { flex: 1 },
  sheet: { maxHeight: '85%', backgroundColor: colors.sky, borderTopWidth: 2, borderColor: colors.ink, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  sheetContent: { padding: 16 },
  sheetTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 },
});
