// The Neighbarkhood front screen: lost dogs, one tile per kind of post with its
// live count, and the two newest posts from other members. The pinned "Bark"
// button belongs to the tab (app/(tabs)/pack.tsx).

import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Glyph, Heading, PaperButton, Slip, type } from '../pack/kit';
import LostAlertCard from '../LostAlertCard';
import { TEMPLATE_GLYPHS, TEMPLATE_ORDER } from './templates';
import { loadCategoryCounts, loadLostAlerts, loadPostsPage, readSeen, type CityLostAlert } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { POST_TEMPLATES, tileDetail } from '../../../shared/cityFeed';
import type { CategoryCounts, CityPost } from '../../../shared/cityFeed';

/** The two newest live posts by other members, paging past your own. */
async function loadLatest(city: string, uid: string, blocked: ReadonlySet<string>): Promise<CityPost[]> {
  const found: CityPost[] = [];
  let cursor: unknown | null = null;
  do {
    const page: Awaited<ReturnType<typeof loadPostsPage>> = await loadPostsPage({ city, blocked, cursor });
    found.push(...page.posts.filter((p) => p.authorUid !== uid && POST_TEMPLATES[p.template]));
    cursor = page.cursor;
  } while (found.length < 2 && cursor);
  return found.slice(0, 2);
}

export default function FrontScreen({ uid, city, reloadToken }: { uid: string; city: string | undefined; reloadToken: number }) {
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [latest, setLatest] = useState<{ posts: CityPost[]; dogs: PackDayAttendee[] }>({ posts: [], dogs: [] });
  const [lost, setLost] = useState<CityLostAlert[]>([]);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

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
          const [nextCounts, posts] = await Promise.all([
            readSeen().then((seen) => loadCategoryCounts(city, seen, blocked)),
            loadLatest(city, uid, blocked),
          ]);
          const dogs = await loadDogCards(posts.map((p) => p.authorUid));
          if (!active) return;
          setCounts(nextCounts);
          setLatest({ posts, dogs });
        } catch (error) {
          console.warn('Failed to load Neighbarkhood:', error);
          if (active) setFailed(true);
        }
      })();
      return () => { active = false; };
    }, [uid, city, reloadToken, retry]),
  );

  if (!city) {
    return <Slip tone="info"><Text style={type.body}>Add your city to your dog’s profile to see what’s happening nearby.</Text></Slip>;
  }

  const newTotal = counts ? TEMPLATE_ORDER.reduce((n, k) => n + counts.byTemplate[k].newCount, 0) : 0;
  const tiles = [
    {
      type: 'all' as const, label: 'All', glyph: 'view-grid' as const, count: counts?.all,
      detail: !counts ? '' : counts.all === 0 ? 'Nothing yet' : newTotal > 0 ? `${newTotal} new` : 'Nothing new',
    },
    ...TEMPLATE_ORDER.map((k) => {
      const c = counts?.byTemplate[k];
      return {
        type: k, label: POST_TEMPLATES[k].label, glyph: TEMPLATE_GLYPHS[k], count: c?.count,
        detail: c ? tileDetail(k, c.count, c.newCount, c.newest) : '',
      };
    }),
  ];

  return (
    <View>
      {lost.map((a) => <LostAlertCard key={a.id} id={a.id} data={a.data} uid={uid} compact />)}
      {failed && (
        <Slip tone="error" style={styles.error}>
          <Text style={type.body}>We couldn’t load your neighbors’ posts.</Text>
          <PaperButton small label="Try again" icon="refresh" onPress={() => setRetry((n) => n + 1)} style={styles.retry} />
        </Slip>
      )}
      <View style={styles.tiles}>
        {tiles.map((t) => (
          <Pressable
            key={t.type}
            onPress={() => router.push({ pathname: '/pack/city/[type]', params: { type: t.type } })}
            accessibilityRole="button"
            accessibilityLabel={t.count === undefined ? t.label : `${t.label}, ${t.count} ${t.count === 1 ? 'post' : 'posts'}, ${t.detail}`}
            style={({ pressed }) => [styles.tile, t.count === 0 && styles.tileEmpty, pressed && styles.pressed]}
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
            const name = latest.dogs.find((d) => d.uid === p.authorUid)?.name ?? p.authorDogName;
            const label = POST_TEMPLATES[p.template].label;
            return (
              <Pressable
                key={p.id}
                onPress={() => router.push({ pathname: '/pack/post/[id]', params: { id: p.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${name}, ${label}: ${p.text}`}
                style={({ pressed }) => [styles.latestRow, pressed && styles.pressed]}
              >
                <Glyph name={TEMPLATE_GLYPHS[p.template]} size={18} />
                <View style={styles.grow}>
                  <Text style={styles.tileLabel} numberOfLines={1}>{name} · {label}</Text>
                  <Text style={type.small} numberOfLines={1}>{p.text}</Text>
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
  latest: { marginTop: 12, gap: 6 },
  latestRow: { ...paperBox, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, paddingHorizontal: 10, paddingVertical: 4 },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.85 },
});
