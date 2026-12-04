// The Pack tab's Sniff Spots view: neighbors' requests and "Ask neighbors" with
// the city's places. The tab owns the scrolling and pull to refresh.

import { useEffect, useState, type MutableRefObject } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { colors } from '../../constants/theme';
import { PaperButton, Slip, type } from '../pack/kit';
import Composer from './Composer';
import PostCard from './PostCard';
import SniffSpots from './SniffSpots';
import { OwnPostsRow, useNeighbors } from './PostGroups';
import { MorePosts, usePostPages } from './usePostPages';
import { markCategorySeen } from '../../lib/cityFeed';
import { useSession } from '../../lib/session';
import { sortForList } from '../../../shared/cityFeed';

interface Props {
  /** A new one reads everything again. */
  reloadToken: number;
  /** Filled with what the tab calls when its scroll nears the end. */
  loadMoreRef: MutableRefObject<(() => void) | null>;
}

export default function SpotsView({ reloadToken, loadMoreRef }: Props) {
  const { user, profile } = useSession();
  const uid = user?.uid;
  const city = profile?.city?.trim();
  const pages = usePostPages('recommend');
  const { list, failed, moreFailed, load, loadMore } = pages;
  const [composing, setComposing] = useState(false);
  const [reloads, setReloads] = useState(0);
  const feed = useNeighbors({ uid, city, template: 'recommend', list, all: false, reloadKey: `${reloadToken}.${reloads}` });

  useEffect(() => { markCategorySeen('recommend'); }, []);
  useEffect(() => { void load(); }, [load, reloadToken]);
  useEffect(() => {
    loadMoreRef.current = () => { if (!moreFailed && !composing) void loadMore(); };
    return () => { loadMoreRef.current = null; };
  });

  if (!uid) return null; // the tab shows the sign-in gate
  if (!city) {
    return (
      <Slip tone="info">
        <Text style={type.body}>Add your city to your dog’s profile to see what’s happening nearby.</Text>
        <PaperButton label="Go to my dog’s profile" onPress={() => router.push('/(tabs)/profile')} />
      </Slip>
    );
  }

  function reload() {
    void load();
    setReloads((n) => n + 1);
  }

  if (composing) {
    return <Composer template="recommend" onCancel={() => setComposing(false)} onPosted={() => setComposing(false)} />;
  }

  // Open requests; blocked authors are left out.
  const asks = list
    ? sortForList('recommend', list.posts.filter((p) => !list.blocked.has(p.authorUid) && p.authorUid !== uid), Date.now())
    : [];

  return (
    <>
      <OwnPostsRow count={feed.ownLive} />
      <SniffSpots
        uid={uid} reloadToken={reloadToken + reloads}
        onAsk={() => setComposing(true)}
        asks={list ? asks.map((post) => (
          <PostCard
            key={post.id} post={post} uid={uid} blocked={list.blocked}
            dog={list.dogs.find((d) => d.uid === post.authorUid)}
            // A changed post arrives through onPostChanged.
            onChanged={(updated) => { if (!updated) reload(); }}
          />
        )) : []}
      />
      {failed && (
        <Slip tone="error" style={styles.block}>
          <Text style={type.body}>We couldn’t load these posts. Check your connection and try again.</Text>
          <PaperButton small label="Try again" icon="refresh" onPress={reload} style={styles.retry} />
        </Slip>
      )}
      {!list && !failed && <ActivityIndicator color={colors.ink} size="large" style={styles.block} />}
      <MorePosts pages={pages} />
    </>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 14 },
  retry: { alignSelf: 'flex-start', marginTop: 10 },
});
