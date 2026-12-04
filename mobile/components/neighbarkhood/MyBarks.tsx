// The My Barks tile's four tabs: your live posts, neighbors' posts you joined,
// your private chats, and your own ended posts. A "New" badge marks what has
// something unread. Rules: shared/cityFeed.ts.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors } from '../../constants/theme';
import { Paper, PaperButton, Slip, Tag, type } from '../pack/kit';
import PostCard, { DogPhoto } from './PostCard';
import FeedTabs from './FeedTabs';
import {
  loadMine, loadOwnPosts, onPostChanged, readSeenMap, readUpdatesSeen, trackPostChanges, updatesFor,
} from '../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { getBlockedUserIds, onBlocksChanged } from '../../lib/blocks';
import { timeAgo } from '../../../shared/lostDog';
import {
  applyPostChanges, chatOther, CITY_FEED_LIMITS, countsTowardLimit, isChatOpen, asPastView, isOpenPost, newByTab, newLines, orderOwnPosts,
  POST_TEMPLATES, shorten, splitOwnPosts,
} from '../../../shared/cityFeed';
import type { CityChat, CityPost, UpdateRow } from '../../../shared/cityFeed';

const TABS = [
  { id: 'mine', label: 'My Barks' },
  { id: 'rebarks', label: 'Re-barks' },
  { id: 'private', label: 'Private Barks' },
  { id: 'past', label: 'Past Barks' },
] as const;
type TabId = (typeof TABS)[number]['id'];

interface Loaded {
  /** All your posts, ended ones included. */
  own: CityPost[];
  joined: CityPost[]; chats: CityChat[]; rows: UpdateRow[];
  blocked: Set<string>; dogs: PackDayAttendee[];
}

export default function MyBarks({ uid, reloadToken }: { uid: string; reloadToken: number }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<TabId>('mine');
  const latest = useRef(0); // a reload makes older reads stale

  // Links pick a tab with ?tab=; cleared so the same link works again.
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => {
    const target = TABS.find((t) => t.id === tabParam)?.id;
    if (!target) return;
    setTab(target);
    router.setParams({ tab: undefined });
  }, [tabParam]);

  const load = useCallback(async () => {
    const run = ++latest.current;
    setFailed(false);
    const saved = trackPostChanges();
    try {
      const blocked = await getBlockedUserIds(uid);
      // A new block hides its posts even if the reads below fail; lines don't name their member, so they clear.
      if (run === latest.current) {
        setData((d) => (d && [...blocked].some((id) => !d.blocked.has(id)) ? { ...d, blocked, rows: [] } : d));
      }
      const [mine, own] = await Promise.all([loadMine(uid, blocked), loadOwnPosts(uid)]);
      const joined = mine.joined.map((j) => j.post);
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
        setData({ own: saved.apply(own), joined: saved.apply(joined), chats: mine.chats, rows, blocked, dogs });
      }
    } catch (error) {
      console.warn('Failed to load My Barks:', error);
      if (run === latest.current) setFailed(true);
    } finally {
      saved.stop();
    }
  }, [uid]);

  // A post closed or deleted here or on its own screen moves or leaves at once.
  useEffect(() => onPostChanged((id, post) => {
    const change = new Map([[id, post]]);
    setData((d) => d && {
      ...d, own: applyPostChanges(d.own, change), joined: applyPostChanges(d.joined, change),
      rows: post ? d.rows : d.rows.filter((r) => r.postId !== id),
    });
  }), []);

  useEffect(() => onBlocksChanged(() => void load()), [load]);
  useFocusEffect(useCallback(() => { void load(); }, [load, reloadToken]));

  function card(post: CityPost, list: Loaded) {
    return (
      <PostCard
        post={post} uid={uid} blocked={list.blocked} compact
        dog={list.dogs.find((d) => d.uid === post.authorUid)}
        onChanged={(updated) => {
          // Closing a post ends its chat, and an own close doesn't re-read.
          if (updated?.closedAtMs) {
            setData((d) => d && {
              ...d, chats: d.chats.map((c) => (c.id === updated.chatId && !c.endedAtMs ? { ...c, endedAtMs: updated.closedAtMs } : c)),
            });
          }
          // Re-read for a deleted or blocked post, or an answer that may be withdrawn.
          if (!updated || updated.authorUid !== uid) void load();
        }}
      />
    );
  }

  /** A live post, under what is new on it; tapping that opens the post, which reads it. */
  function entry(post: CityPost, list: Loaded, line: UpdateRow | undefined) {
    const when = line ? timeAgo(line.atMs, Date.now()) : '';
    return (
      <View key={post.id}>
        {line && (
          <Pressable
            onPress={() => router.push({ pathname: '/pack/post/[id]', params: { id: post.id } })}
            accessibilityRole="button" accessibilityLabel={`New: ${line.text}, ${when}`}
            style={({ pressed }) => [styles.line, pressed && styles.pressed]}
          >
            <Tag label="New" />
            <Text style={[type.strong, styles.grow]}>{line.text}</Text>
          </Pressable>
        )}
        {card(post, list)}
      </View>
    );
  }

  function chatRow(chat: CityChat, list: Loaded, fresh: boolean) {
    const other = chatOther(chat, uid);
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

  const empty = (text: string) => <Paper style={styles.block}><Text style={type.soft}>{text}</Text></Paper>;

  function contents(list: Loaded) {
    const now = Date.now();
    const split = splitOwnPosts(list.own, now);
    const live = split.posts.filter((p) => isOpenPost(p, now));
    // Past holds closed posts too, from the moment they close.
    const past = [...split.posts.filter((p) => !isOpenPost(p, now)), ...split.past]
      .sort((a, b) => (b.closedAtMs || b.expiresAtMs) - (a.closedAtMs || a.expiresAtMs));
    const joined = list.joined
      .filter((p) => isOpenPost(p, now) && !list.blocked.has(p.authorUid))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    const chats = list.chats.filter((c) => c.expiresAtMs > now && !list.blocked.has(chatOther(c, uid).uid));
    // A post that has left these lists has nothing new left, even before the next read.
    const open = new Set([...live, ...joined].map((p) => p.id));
    const lines = newLines(list.rows).filter((r) => !r.postId || open.has(r.postId));
    const fresh = newByTab(lines);
    const newIds = new Set(lines.flatMap((r) => r.postId ?? []));
    const postLine = (p: CityPost) => lines.find((r) => r.postId === p.id);
    const chatFresh = (c: CityChat) => lines.some((r) => r.chatId === c.id);

    let body: ReactNode;
    if (tab === 'mine') {
      body = (
        <>
          <Text style={[type.soft, styles.block]}>
            {live.filter(countsTowardLimit).length} of {CITY_FEED_LIMITS.maxLivePerAuthor} live posts
          </Text>
          {live.length === 0 ? empty('Nothing posted yet.') : orderOwnPosts(live, newIds, now).map((p) => entry(p, list, postLine(p)))}
        </>
      );
    } else if (tab === 'rebarks') {
      body = joined.length === 0
        ? empty('Answer or reply to a neighbor’s post and it shows up here.')
        : joined.map((p) => entry(p, list, postLine(p)));
    } else if (tab === 'private') {
      body = chats.length === 0
        ? empty('When you pick someone, or someone picks you, your chat shows up here.')
        : chats.map((c) => chatRow(c, list, chatFresh(c)));
    } else {
      body = past.length === 0
        ? empty('Your closed and expired posts show up here for 30 days.')
        : past.map((p) => (
          <View key={p.id}>
            {card(asPastView(p), list)}
            {chats.filter((c) => c.postId === p.id).map((c) => chatRow(c, list, chatFresh(c)))}
          </View>
        ));
    }

    return (
      <>
        <FeedTabs
          tabs={TABS.map((t) => ({ ...t, count: (t.id === 'past' ? 0 : fresh[t.id]) || undefined }))}
          selected={tab} onSelect={(id) => setTab(id as TabId)}
        />
        {body}
      </>
    );
  }

  return (
    <View>
      {failed && (
        <Slip tone="error" style={styles.block}>
          <Text style={type.body}>We couldn’t load your posts. Check your connection and try again.</Text>
          <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} style={styles.retry} />
        </Slip>
      )}
      {!data && !failed && <ActivityIndicator color={colors.ink} style={styles.block} />}
      {data && contents(data)}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 14 },
  retry: { alignSelf: 'flex-start', marginTop: 10 },
  chat: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginBottom: 4 },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.85 },
});
