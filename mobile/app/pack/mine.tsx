// My Barks: what is new, this member's live posts, then the neighbors' posts they
// answered, their private chats and their past posts.
// /pack/mine

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, Paper, PaperButton, PinkButton, Slip, Tag, type } from '../../components/pack/kit';
import PostCard, { DogPhoto } from '../../components/neighbarkhood/PostCard';
import { TEMPLATE_GLYPHS } from '../../components/neighbarkhood/templates';
import { useSession } from '../../lib/session';
import {
  loadMine, loadOwnPosts, onPostChanged, readSeenMap, readUpdatesSeen, trackPostChanges, updatesFor,
} from '../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { getBlockedUserIds } from '../../lib/blocks';
import { timeAgo } from '../../../shared/lostDog';
import {
  chatOther, CITY_FEED_LIMITS, countsTowardLimit, isChatOpen, isPostLive, newLines, orderOwnPosts, POST_TEMPLATES, shorten, splitOwnPosts,
} from '../../../shared/cityFeed';
import type { CityChat, CityPost, UpdateRow } from '../../../shared/cityFeed';

/** How many of your posts show before "See all". */
const OWN_SHOWN = 2;

interface Loaded {
  own: CityPost[]; joined: CityPost[]; past: CityPost[]; chats: CityChat[]; rows: UpdateRow[];
  blocked: Set<string>; dogs: PackDayAttendee[];
}
type Fold = 'joined' | 'chats' | 'past';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack?view=feed');
}

function openLine(row: UpdateRow) {
  if (row.chatId) router.push({ pathname: '/pack/chats/[id]', params: { id: row.chatId } });
  else if (row.postId) router.push({ pathname: '/pack/post/[id]', params: { id: row.postId } });
}

export default function MineScreen() {
  const { user, loading: sessionLoading } = useSession();
  const uid = user?.uid;
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [allOwn, setAllOwn] = useState(false);
  const [open, setOpen] = useState<Partial<Record<Fold, boolean>>>({});
  const latest = useRef(0); // a reload makes older reads stale

  const load = useCallback(async () => {
    if (!uid) return;
    const run = ++latest.current;
    setFailed(false);
    const saved = trackPostChanges();
    try {
      const blocked = await getBlockedUserIds(uid);
      // A new block hides its posts even if the reads below fail; lines don't name their member, so they clear.
      if (run === latest.current) {
        setData((d) => (d && [...blocked].some((id) => !d.blocked.has(id)) ? { ...d, blocked, rows: [] } : d));
      }
      const [mine, all] = await Promise.all([loadMine(uid, blocked), loadOwnPosts(uid)]);
      const joined = mine.joined.map((j) => j.post);
      const now = Date.now();
      const split = splitOwnPosts(all, now);
      // Past holds closed posts too, from the moment they close.
      const past = [...split.posts.filter((p) => p.closedAtMs > 0), ...split.past];
      const [dogs, rows] = await Promise.all([
        loadDogCards([...new Set([
          uid,
          ...joined.map((p) => p.authorUid),
          ...mine.chats.map((c) => chatOther(c, uid).uid),
        ])]),
        // On its own: without it your posts still show, with nothing marked new.
        (async () => updatesFor(uid, blocked, mine, await readUpdatesSeen(), await readSeenMap()))().catch((error) => {
          console.warn('Failed to load updates:', error);
          if (run === latest.current) setFailed(true);
          return [];
        }),
      ]);
      if (run === latest.current) {
        setData({ own: saved.apply(mine.posts), joined: saved.apply(joined), past: saved.apply(past), chats: mine.chats, rows, blocked, dogs });
      }
    } catch (error) {
      console.warn('Failed to load My Barks:', error);
      if (run === latest.current) setFailed(true);
    } finally {
      saved.stop();
      if (run === latest.current) setRefreshing(false);
    }
  }, [uid]);

  // A deleted or blocked post leaves at once, even if the re-read fails.
  useEffect(() => onPostChanged((id, post) => {
    if (post) return;
    const drop = (posts: CityPost[]) => posts.filter((p) => p.id !== id);
    setData((d) => d && { ...d, own: drop(d.own), joined: drop(d.joined), past: drop(d.past), rows: d.rows.filter((r) => r.postId !== id) });
  }), []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function card(post: CityPost, list: Loaded) {
    return (
      <PostCard
        key={post.id} post={post} uid={uid!} blocked={list.blocked} compact
        dog={list.dogs.find((d) => d.uid === post.authorUid)}
        onChanged={(updated) => {
          if (updated) {
            const swap = (posts: CityPost[]) => posts.map((p) => (p.id === updated.id ? updated : p));
            // Closing a post ends its chat, and an own close doesn't re-read.
            const end = (chats: CityChat[]) => (updated.closedAtMs
              ? chats.map((c) => (c.id === updated.chatId && !c.endedAtMs ? { ...c, endedAtMs: updated.closedAtMs } : c))
              : chats);
            setData((d) => d && { ...d, own: swap(d.own), joined: swap(d.joined), past: swap(d.past), chats: end(d.chats) });
          }
          // Re-read for a deleted or blocked post, or an answer that may be withdrawn.
          // An own post just closed stays on screen with its outcome until the next visit.
          if (!updated || updated.authorUid !== uid) void load();
        }}
      />
    );
  }

  function chatRow(chat: CityChat, list: Loaded, fresh: boolean) {
    const other = chatOther(chat, uid!);
    const dog = list.dogs.find((d) => d.uid === other.uid);
    const name = dog?.name ?? other.dogName;
    const status = isChatOpen(chat, Date.now()) ? 'Open' : 'Closed';
    const last = chat.lastMessage;
    return (
      <Pressable
        key={chat.id}
        onPress={() => router.push({ pathname: '/pack/chats/[id]', params: { id: chat.id } })}
        accessibilityRole="button"
        accessibilityLabel={`Private chat with ${name}, ${status}`}
        accessibilityValue={fresh ? { text: 'New' } : undefined}
        style={({ pressed }) => [styles.block, pressed && styles.pressed]}
      >
        <Paper style={styles.chat}>
          <DogPhoto dog={dog} />
          <View style={styles.grow}>
            <Text style={type.strong}>{name}</Text>
            <Text style={type.soft}>{POST_TEMPLATES[chat.template].label} · {status}</Text>
            <Text style={type.small} numberOfLines={1}>{last ? `${last.dogName}: ${shorten(last.text, 60)}` : 'No messages yet'}</Text>
          </View>
          {fresh && <Tag label="New" />}
        </Paper>
      </Pressable>
    );
  }

  /** A row that opens its list in place. */
  function fold(key: Fold, title: string, count: number | undefined, empty: string, items: ReactNode[]) {
    const shown = !!open[key];
    return (
      <View>
        <Pressable
          onPress={() => setOpen((o) => ({ ...o, [key]: !shown }))}
          accessibilityRole="button" accessibilityState={{ expanded: shown }}
          style={({ pressed }) => [styles.block, pressed && styles.pressed]}
        >
          <Paper style={styles.fold}>
            <Text style={[type.strong, styles.grow]}>{title}</Text>
            {!!count && <Text style={type.strong}>{count}</Text>}
            <Glyph name={shown ? 'chevron-down' : 'chevron-right'} size={22} />
          </Paper>
        </Pressable>
        {shown && (items.length > 0 ? items : <Paper style={styles.block}><Text style={type.soft}>{empty}</Text></Paper>)}
      </View>
    );
  }

  function contents(list: Loaded) {
    const now = Date.now();
    // A post closed on this screen has nothing new left, even before the next read.
    const closed = new Set([...list.own, ...list.joined].filter((p) => p.closedAtMs > 0).map((p) => p.id));
    const lines = newLines(list.rows).filter((r) => !r.postId || !closed.has(r.postId));
    const newIds = new Set(lines.flatMap((r) => r.postId ?? []));
    const own = orderOwnPosts(list.own, newIds, now);
    const chats = list.chats.filter((c) => !list.blocked.has(chatOther(c, uid!).uid));
    const joined = list.joined.filter((p) => !list.blocked.has(p.authorUid));
    return (
      <>
        {lines.length > 0 && (
          <>
            <Heading size={24} style={styles.section}>New</Heading>
            {lines.map((row) => {
              const when = timeAgo(row.atMs, now);
              return (
                <Pressable
                  key={row.key} onPress={() => openLine(row)}
                  accessibilityRole="button" accessibilityLabel={`${row.text}, ${when}`}
                  style={({ pressed }) => [styles.block, pressed && styles.pressed]}
                >
                  <Paper style={styles.line}>
                    <Glyph name={TEMPLATE_GLYPHS[row.template]} size={28} />
                    <View style={styles.grow}>
                      <Text style={type.strong}>{row.text}</Text>
                      <Text style={type.small}>{when}</Text>
                    </View>
                  </Paper>
                </Pressable>
              );
            })}
          </>
        )}
        <View style={styles.section}>
          <Heading size={24}>Your posts</Heading>
          <Text style={type.soft}>
            {list.own.filter((p) => isPostLive(p, now) && !p.closedAtMs && countsTowardLimit(p)).length} of {CITY_FEED_LIMITS.maxLivePerAuthor} live posts
          </Text>
        </View>
        {own.length === 0
          ? <Paper style={styles.block}><Text style={type.soft}>Nothing posted yet.</Text></Paper>
          : (allOwn ? own : own.slice(0, OWN_SHOWN)).map((p) => card(p, list))}
        {!allOwn && own.length > OWN_SHOWN && (
          <PaperButton small label={`See all ${own.length}`} onPress={() => setAllOwn(true)} style={styles.block} />
        )}
        {fold('joined', 'Posts you joined', joined.length, 'Answer a post and it shows up here.', joined.map((p) => card(p, list)))}
        {fold('chats', 'Private chats', chats.length, 'When you pick someone, or someone picks you, your chat shows up here.',
          chats.map((c) => chatRow(c, list, lines.some((r) => r.chatId === c.id))))}
        {fold('past', 'Past posts', undefined, 'Closed and expired posts show up here.', list.past.map((p) => card(p, list)))}
      </>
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
    body = (
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.ink} />}
      >
        {failed && (
          <Slip tone="error" style={styles.block}>
            <Text style={type.body}>We couldn’t load your posts. Check your connection and try again.</Text>
            <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} style={styles.retry} />
          </Slip>
        )}
        {data && contents(data)}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader title="My Barks" onBack={goBack} backLabel="Back to your neighbors" />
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
  chat: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.85 },
});
