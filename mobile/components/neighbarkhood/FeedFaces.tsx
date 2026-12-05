// Other members' dogs on a feed card: the photo stack of who's in on a walk, and
// the newest reply. Mirrors web/components/neighbarkhood/FeedFaces.tsx.

import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '../../constants/theme';
import { Glyph, type } from '../pack/kit';
import { loadNewestReply } from '../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import type { CityPost, CityReply } from '../../../shared/cityFeed';
import { seeAllText, whosInStack, type FaceDog } from '../../../shared/feedFaces';
import { ago, Avatar, message } from './CardParts';

export function WhosIn({ count, dogs }: { count: number; dogs: FaceDog[] }) {
  const stack = whosInStack(count, dogs);
  if (!stack) return null;
  return (
    <View style={styles.who} accessible accessibilityLabel={stack.line} accessibilityLiveRegion="polite">
      {stack.faces.length > 0 && (
        <View style={styles.faces}>
          {stack.faces.map((d, i) => (
            <View key={d.uid} style={[styles.face, i > 0 && styles.overlap]}>
              {d.photo ? <Image source={{ uri: d.photo }} style={styles.photo} /> : <Glyph name="paw" size={12} />}
            </View>
          ))}
          {stack.more > 0 && <Text style={styles.more}>+{stack.more}</Text>}
        </View>
      )}
      <Text style={[type.strong, styles.grow]}>{stack.line}</Text>
    </View>
  );
}

/** The newest reply under a card's icon row, and "See all N". One read, plus the replier's photo. */
export function ReplyPreview({ post, blocked }: { post: CityPost; blocked: ReadonlySet<string> }) {
  const [reply, setReply] = useState<CityReply | null>(null);
  const [dog, setDog] = useState<PackDayAttendee | null>(null);
  const { id, past, replyCount } = post;

  useEffect(() => {
    let active = true;
    loadNewestReply(id, blocked, past)
      .then(async (next) => {
        if (!active) return;
        setReply(next);
        if (!next) return;
        const [card] = await loadDogCards([next.uid]);
        if (active) setDog(card ?? null);
      })
      // Only a preview: the post's screen has the replies and says when they fail.
      .catch((e) => console.warn('Failed to load the newest reply:', e));
    return () => { active = false; };
  }, [id, past, replyCount, blocked]);

  if (!reply || blocked.has(reply.uid)) return null;
  const card = dog?.uid === reply.uid ? dog : null;
  const name = card?.name ?? reply.dogName;
  const all = seeAllText(replyCount, blocked.size > 0);
  const open = () => router.push({ pathname: '/pack/post/[id]', params: { id } });
  return (
    <View style={styles.preview}>
      <Pressable onPress={open} style={styles.reply} accessibilityRole="button" accessibilityHint="Opens the post">
        <Avatar src={card?.photo} name={name} size={28} />
        <View style={styles.grow}>
          <View style={styles.byline}>
            <Text style={[type.strong, styles.name]} numberOfLines={1}>{name}</Text>
            <Text style={type.small}>{ago(reply.createdAtMs)}</Text>
          </View>
          <Text style={message} numberOfLines={2}>{reply.text}</Text>
        </View>
      </Pressable>
      {all && (
        <Pressable onPress={open} style={styles.all} accessibilityRole="button">
          <Text style={type.small}>{all}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  who: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  faces: { flexDirection: 'row', alignItems: 'center' },
  face: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#fff', backgroundColor: colors.creamDark, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
  overlap: { marginLeft: -6 },
  more: { ...type.small, marginLeft: 4 },
  grow: { flex: 1, minWidth: 0 },
  preview: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 8 },
  reply: { flexDirection: 'row', gap: 8, minHeight: 44 },
  byline: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  name: { flexShrink: 1 },
  all: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
});
