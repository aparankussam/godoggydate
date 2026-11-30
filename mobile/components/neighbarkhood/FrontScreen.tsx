// The Neighbarkhood front screen: lost dogs, one tile per kind of post with its
// live count, the way to Mine, and the latest from other members. The pinned "Bark"
// button belongs to the tab (app/(tabs)/pack.tsx).

import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Glyph, Heading, PaperButton, Slip, type } from '../pack/kit';
import LostAlertCard from '../LostAlertCard';
import { TEMPLATE_GLYPHS, TEMPLATE_ORDER } from './templates';
import {
  loadCategoryCounts, loadLatestActivity, loadLostAlerts, loadMine, readMineSeen, readSeen, type CityLostAlert,
} from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import {
  activityLine, isChatNew, isMineNew, isTileEmpty, latestActivity, mineDetail, pickWaiting, POST_TEMPLATES, tileDetail,
} from '../../../shared/cityFeed';
import type { CategoryCounts, CityPost } from '../../../shared/cityFeed';
import { placeCityKey } from '../../../shared/places';
import { useSession } from '../../lib/session';

export default function FrontScreen({ uid, city, reloadToken }: { uid: string; city: string | undefined; reloadToken: number }) {
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [latest, setLatest] = useState<{ posts: CityPost[]; dogs: PackDayAttendee[]; blocked: Set<string> }>(
    { posts: [], dogs: [], blocked: new Set() },
  );
  const [mine, setMine] = useState<{ total: number; fresh: number; waiting: boolean } | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const state = useSession().profile?.state?.trim();
  // For the Sniff Spots tile's number of places.
  const cityKey = city && state ? placeCityKey(city, state) : undefined;

  useFocusEffect(
    useCallback(() => {
      if (!city) return undefined;
      let active = true;
      setFailed(false);
      void (async () => {
        try {
          const blocked = await getBlockedUserIds(uid);
          // On its own, so a failed count never hides a lost dog.
          void loadLostAlerts(city, blocked).then((alerts) => { if (active) setLost(alerts); });
          // Also on its own: without it the row shows its plain wording, never an old count.
          void Promise.all([loadMine(uid, blocked), readMineSeen()])
            .then(([m, seenAt]) => {
              const items = [...m.posts, ...m.joined.map((j) => j.post)];
              if (!active) return;
              setMine({
                total: items.length + m.chats.length,
                fresh: items.filter((p) => isMineNew(p, uid, seenAt, blocked)).length
                  + m.chats.filter((c) => isChatNew(c, uid, seenAt)).length,
                waiting: m.posts.some((p) => pickWaiting(p, Date.now())),
              });
            })
            .catch((error) => {
              console.warn('Failed to load Mine:', error);
              if (active) setMine(null);
            });
          const [nextCounts, posts] = await Promise.all([
            readSeen().then((seen) => loadCategoryCounts(city, uid, seen, blocked, cityKey)),
            loadLatestActivity(city, uid, blocked),
          ]);
          const dogs = await loadDogCards(posts.map((p) => p.authorUid));
          if (!active) return;
          setCounts(nextCounts);
          setLatest({ posts, dogs, blocked });
        } catch (error) {
          console.warn('Failed to load Neighbarkhood:', error);
          if (active) setFailed(true);
        }
      })();
      return () => { active = false; };
    }, [uid, city, cityKey, reloadToken, retry]),
  );

  if (!city) {
    return (
      <Slip tone="info">
        <Text style={type.body}>Add your city to your dog’s profile to see what’s happening nearby.</Text>
        <PaperButton label="Go to my dog’s profile" onPress={() => router.push('/(tabs)/profile')} />
      </Slip>
    );
  }

  const newTotal = counts ? TEMPLATE_ORDER.reduce((n, k) => n + counts.byTemplate[k].newCount, 0) : 0;
  const tiles = [
    {
      type: 'all' as const, label: 'All', glyph: 'view-grid' as const, count: counts?.all, empty: counts?.all === 0,
      detail: !counts ? '' : counts.all === 0 ? 'Nothing yet' : newTotal > 0 ? `${newTotal} new` : 'Nothing new',
    },
    ...TEMPLATE_ORDER.map((k) => {
      const c = counts?.byTemplate[k];
      return {
        type: k, label: POST_TEMPLATES[k].label, glyph: TEMPLATE_GLYPHS[k], count: c?.count,
        empty: !!c && isTileEmpty(k, c.count, c.places),
        detail: c ? tileDetail(k, c.count, c.newCount, c.newest, Date.now(), c.places) : '',
      };
    }),
  ];

  const detail = mineDetail(mine?.total ?? 0, mine?.fresh ?? 0, mine?.waiting ?? false);

  return (
    <View>
      {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} compact />)}
      {failed && (
        <Slip tone="error" style={styles.error}>
          <Text style={type.body}>We couldn’t load your neighbors’ posts.</Text>
          <PaperButton small label="Try again" icon="refresh" onPress={() => setRetry((n) => n + 1)} style={styles.retry} />
        </Slip>
      )}
      <Pressable
        onPress={() => router.push('/pack/mine')}
        accessibilityRole="button"
        accessibilityLabel={`Mine, ${detail}`}
        style={({ pressed }) => [styles.latestRow, styles.mine, pressed && styles.pressed]}
      >
        <Glyph name="account-circle" size={18} />
        <View style={styles.grow}>
          <Text style={styles.tileLabel}>Mine</Text>
          <Text style={type.small} numberOfLines={1}>{detail}</Text>
        </View>
        <Glyph name="chevron-right" size={18} />
      </Pressable>
      <View style={styles.tiles}>
        {tiles.map((t) => (
          <Pressable
            key={t.type}
            onPress={() => router.push({ pathname: '/pack/city/[type]', params: { type: t.type } })}
            accessibilityRole="button"
            accessibilityLabel={t.count === undefined ? t.label : `${t.label}, ${t.count} ${t.count === 1 ? 'post' : 'posts'}, ${t.detail}`}
            style={({ pressed }) => [styles.tile, t.empty && styles.tileEmpty, pressed && styles.pressed]}
          >
            <View style={styles.tileTop}>
              <Glyph name={t.glyph} size={18} />
              <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit>{t.label}</Text>
              {!!t.count && <Text style={styles.tileCount}>{t.count}</Text>}
            </View>
            <Text style={type.small} numberOfLines={1}>{t.detail}</Text>
          </Pressable>
        ))}
      </View>

      {latest.posts.length > 0 && (
        <View style={styles.latest}>
          <Heading size={18}>Latest from neighbors</Heading>
          {latest.posts.map((p) => {
            const activity = latestActivity(p, latest.blocked);
            if (!activity) return null;
            // A replier's name comes with the reply; the author's from their dog card.
            const name = (activity.kind !== 'replied' && latest.dogs.find((d) => d.uid === p.authorUid)?.name) || activity.actorName;
            const line = `${activityLine(activity.kind, name)} · ${POST_TEMPLATES[p.template].label}`;
            return (
              <Pressable
                key={p.id}
                onPress={() => router.push({ pathname: '/pack/post/[id]', params: { id: p.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${line}: ${activity.text}`}
                style={({ pressed }) => [styles.latestRow, pressed && styles.pressed]}
              >
                <Glyph name={TEMPLATE_GLYPHS[p.template]} size={18} />
                <View style={styles.grow}>
                  <Text style={styles.tileLabel} numberOfLines={1}>{line}</Text>
                  <Text style={type.small} numberOfLines={1}>{activity.text}</Text>
                </View>
                <Glyph name="chevron-right" size={18} />
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const paperBox = { borderWidth: 2, borderColor: colors.ink, borderRadius: 16, backgroundColor: colors.cream } as const;

const styles = StyleSheet.create({
  error: { marginBottom: 10 },
  retry: { alignSelf: 'flex-start', marginTop: 10 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  tile: { ...paperBox, width: '48.5%', minHeight: 58, paddingHorizontal: 10, paddingVertical: 6, justifyContent: 'center' },
  tileEmpty: { borderStyle: 'dashed' },
  tileTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tileLabel: { flexShrink: 1, fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  tileCount: { marginLeft: 'auto', fontFamily: fonts.display, fontSize: 18, color: colors.ink },
  mine: { marginBottom: 8 },
  latest: { marginTop: 12, gap: 6 },
  latestRow: { ...paperBox, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, paddingHorizontal: 10, paddingVertical: 4 },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.85 },
});
