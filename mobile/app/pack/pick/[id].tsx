// The poster picks who gets a post, which opens a private chat with them.
// /pack/pick/[id]

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors } from '../../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, Paper, PaperButton, PinkButton, type } from '../../../components/pack/kit';
import { DogLink, DogPhoto } from '../../../components/neighbarkhood/PostCard';
import { ageLabel } from '../../../components/discover/DiscoverBits';
import { useSession } from '../../../lib/session';
import { emitPostChanged, loadChat, loadPickCandidates, loadPost, pickCityPost } from '../../../lib/cityFeed';
import { getBlockedUserIds } from '../../../lib/blocks';
import { openReportSheet } from '../../../lib/reports';
import { humanName } from '../../../../shared/safetyWording';
import { isPostLive, pickConfirm, pickEnding, pickLabel, shorten } from '../../../../shared/cityFeed';
import type { CityChat, CityPost, PostTemplate } from '../../../../shared/cityFeed';

const HEADINGS: Partial<Record<PostTemplate, string>> = {
  free_lend: 'Dogs who’d like it', sitter_swap: 'Neighbors who can help', found_dog: 'Might be theirs',
};

interface Loaded {
  post: CityPost;
  rows: Awaited<ReturnType<typeof loadPickCandidates>>;
  /** The pick that stands, unless that member is blocked. */
  current: CityChat | null;
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack?view=feed');
}

export default function PickScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const postId = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const { user, loading: sessionLoading } = useSession();
  const uid = user?.uid;

  // undefined while loading, null when this post takes no pick from this member.
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const pickingRef = useRef(false); // state alone lets a same-frame double tap through
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!uid) return;
    const run = ++latest.current;
    setFailed(false);
    try {
      const [blocked, post] = await Promise.all([getBlockedUserIds(uid), loadPost(postId)]);
      const open = post && post.authorUid === uid && pickEnding(post.template)
        && !post.closedAtMs && !post.claimed && isPostLive(post, Date.now());
      if (!open) {
        if (run === latest.current) setData(null);
        return;
      }
      const [rows, chat] = await Promise.all([
        loadPickCandidates(post, uid, blocked),
        post.chatId ? loadChat(post.chatId) : null,
      ]);
      const current = chat && !chat.endedAtMs && !blocked.has(chat.pickedUid) ? chat : null;
      if (run === latest.current) setData({ post, rows, current });
    } catch (error) {
      console.warn('Failed to load picks:', error);
      if (run === latest.current) setFailed(true);
    }
  }, [uid, postId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function pick(post: CityPost, pickedUid: string) {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setPicking(pickedUid);
    const result = await pickCityPost(post.id, pickedUid);
    if ('error' in result) {
      pickingRef.current = false;
      setPicking(null);
      Alert.alert('That didn’t go through', result.error);
      void load(); // they may have stopped asking, or the post may have ended
      return;
    }
    emitPostChanged(post.id, { ...post, pickedAtMs: Date.now(), chatId: result.chatId });
    // The ref stays set: this screen is being replaced.
    router.replace({ pathname: '/pack/chats/[id]', params: { id: result.chatId } });
  }

  function confirm(post: CityPost, pickedUid: string, name: string, previous: string | null) {
    if (pickingRef.current) return;
    const copy = pickConfirm(name, previous);
    Alert.alert(copy.title, copy.body, [
      { text: 'Not now', style: 'cancel' },
      { text: copy.confirm, onPress: () => void pick(post, pickedUid) },
    ]);
  }

  let body;
  if (!sessionLoading && !uid) {
    body = <Gate heading="Sign in to pick"><PinkButton label="Sign in or sign up" onPress={() => router.replace('/welcome')} /></Gate>;
  } else if (data === null) {
    body = <Gate heading="This post doesn’t take a pick right now."><PaperButton label="Back" onPress={goBack} /></Gate>;
  } else if (data) {
    body = (
      <ScrollView contentContainerStyle={styles.content}>
        <Heading size={24}>
          {data.post.swap === 'offer' ? 'Neighbors who said yes please' : HEADINGS[data.post.template]}
        </Heading>
        {data.rows.length === 0 && <Paper style={styles.card}><Text style={type.soft}>Nobody has asked yet.</Text></Paper>}
        {data.rows.map((row) => {
          const name = row.dog?.name ?? 'A neighbor’s dog';
          const facts = row.dog ? [row.dog.profile.breed, ageLabel(row.dog.profile.age)].filter(Boolean).join(' · ') : '';
          const picked = data.current?.pickedUid === row.uid;
          return (
            <Paper key={row.uid} style={styles.card}>
              <DogLink
                uid={row.uid} name={name}
                hint={[facts, row.miles === null ? '' : `${row.miles} mi away`].filter(Boolean).join(', ') || undefined}
              >
                <DogPhoto dog={row.dog} />
                <View style={styles.grow}>
                  <Text style={type.strong}>{name}</Text>
                  {!!facts && <Text style={type.soft}>{facts}</Text>}
                  {row.miles !== null && <Text style={type.small}>{row.miles} mi away</Text>}
                </View>
              </DogLink>
              {!!row.reply && <Text style={type.body}>“{shorten(row.reply.text, 80)}”</Text>}
              <PaperButton
                small label={picked ? 'Picked' : 'Pick'} selected={picked} icon={picked ? 'check' : undefined}
                accessibilityLabel={picked ? `Picked ${name}` : `Pick ${name}`}
                busy={picking === row.uid} disabled={picked || picking !== null}
                onPress={() => confirm(data.post, row.uid, name, data.current?.pickedDogName ?? null)}
              />
              {!!uid && row.uid !== uid && (
                <PaperButton
                  small label="Report or block" icon="flag"
                  accessibilityLabel={`Report or block ${humanName(name)}`}
                  onPress={() => openReportSheet(
                    { reporterId: uid, targetUserId: row.uid, source: 'cityfeed', postId: data.post.id, messageId: row.reply?.id },
                    { name, onBlocked: () => void load() },
                  )}
                />
              )}
            </Paper>
          );
        })}
      </ScrollView>
    );
  } else if (failed) {
    body = <Gate heading="We couldn’t load this"><PaperButton label="Try again" icon="refresh" onPress={() => void load()} /></Gate>;
  } else {
    body = <View style={styles.center}><ActivityIndicator color={colors.ink} size="large" /></View>;
  }

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader title={data ? pickLabel(data.post.template) : 'Pick who gets it'} onBack={goBack} />
      {body}
    </SafeAreaView>
  );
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
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  heading: { textAlign: 'center' },
  card: { gap: 10 },
  grow: { flex: 1, minWidth: 0 },
});
