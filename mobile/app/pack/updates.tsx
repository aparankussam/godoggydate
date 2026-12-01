// Updates: replies, answers, picks and messages since this device last looked.
// /pack/updates

import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, Paper, PaperButton, PinkButton, Slip, type } from '../../components/pack/kit';
import { TEMPLATE_GLYPHS } from '../../components/neighbarkhood/templates';
import { useSession } from '../../lib/session';
import { loadUpdates, markUpdatesSeen, readUpdatesSeen } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { timeAgo } from '../../../shared/lostDog';
import type { UpdateRow } from '../../../shared/cityFeed';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack?view=feed');
}

function open(row: UpdateRow) {
  if (row.chatId) router.push({ pathname: '/pack/chats/[id]', params: { id: row.chatId } });
  else if (row.postId) router.push({ pathname: '/pack/post/[id]', params: { id: row.postId } });
}

export default function UpdatesScreen() {
  const { user, loading: sessionLoading } = useSession();
  const uid = user?.uid;
  const [rows, setRows] = useState<UpdateRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0); // a reload makes older reads stale
  const hidden = useRef<ReadonlySet<string>>(new Set()); // the blocks the rows on screen were built with

  const load = useCallback(async () => {
    if (!uid) return;
    const run = ++latest.current;
    setFailed(false);
    try {
      const [blocked, seenAt] = await Promise.all([getBlockedUserIds(uid), readUpdatesSeen()]);
      // Rows don't name their member, so a new block clears them even if the reads below fail.
      if (run === latest.current && [...blocked].some((id) => !hidden.current.has(id))) setRows(null);
      hidden.current = blocked;
      const next = await loadUpdates(uid, blocked, seenAt);
      if (run !== latest.current) return;
      setRows(next);
      markUpdatesSeen(); // only once the rows are on screen
    } catch (error) {
      console.warn('Failed to load Updates:', error);
      if (run === latest.current) setFailed(true);
    } finally {
      if (run === latest.current) setRefreshing(false);
    }
  }, [uid]);

  useFocusEffect(useCallback(() => {
    void load();
    // A read that finishes after leaving must not mark rows nobody saw.
    return () => { latest.current += 1; setRefreshing(false); };
  }, [load]));

  let body;
  if (!sessionLoading && !uid) {
    body = (
      <View style={styles.center}>
        <Glyph name="paw" size={40} />
        <Heading size={24} style={styles.heading}>Sign in to see your updates</Heading>
        <PinkButton label="Sign in or sign up" onPress={() => router.replace('/welcome')} />
      </View>
    );
  } else if (!rows && !failed) {
    body = <View style={styles.center}><ActivityIndicator color={colors.ink} size="large" /></View>;
  } else {
    const now = Date.now();
    body = (
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.ink} />}
      >
        {failed && (
          <Slip tone="error" style={styles.block}>
            <Text style={type.body}>We couldn’t load your updates. Check your connection and try again.</Text>
            <PaperButton small label="Try again" icon="refresh" onPress={() => void load()} style={styles.retry} />
          </Slip>
        )}
        {rows?.length === 0 && (
          <Paper><Text style={type.soft}>Nothing new yet. Replies and picks show up here.</Text></Paper>
        )}
        {rows?.map((row) => {
          const when = timeAgo(row.atMs, now);
          return (
            <Pressable
              key={row.key}
              onPress={() => open(row)}
              accessibilityRole="button"
              accessibilityLabel={`${row.unread ? 'Unread. ' : ''}${row.text}, ${when}`}
              style={({ pressed }) => [styles.block, pressed && styles.pressed]}
            >
              <Paper style={[styles.row, !row.unread && styles.read]}>
                <Glyph name={TEMPLATE_GLYPHS[row.template]} size={28} />
                <View style={styles.grow}>
                  <Text style={type.strong}>{row.text}</Text>
                  <Text style={type.small}>{when}</Text>
                </View>
                {row.unread && <View style={styles.dot} />}
              </Paper>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader title="Updates" onBack={goBack} backLabel="Back to your neighbors" />
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  heading: { textAlign: 'center' },
  block: { marginBottom: 14 },
  retry: { alignSelf: 'flex-start', marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  read: { opacity: 0.65 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.rose },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.85 },
});
