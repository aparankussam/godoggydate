// mobile/components/discover/Strips.tsx
// The two sideways strips on the Discover landing: "Fresh barks" from the city,
// and "New toys" from the Playroom. Mirrors web/components/discover/Strips.tsx.

import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { POST_TEMPLATES, type CityPost } from '../../../shared/cityFeed';
import { TAG_COLORS, TYPE_TONE, tagTime } from '../../../shared/postCards';
import { barklePlayed, toyStrip } from '../../../shared/discoverLanding';
import { puzzleNumberForDate } from '../../../shared/barkle';
import { barkleStreak, normalizeBarkle, progressKeys, type BarkleHistory } from '../../../shared/progress';
import { CHARMS, charmLabel, useCharms, type Charm } from '../../lib/charms';
import { readStoredJSON } from '../../lib/progressSync';
import { trackEvent } from '../../lib/analytics';

function Strip({ title, link, onLink, children }: { title: string; link?: string; onLink?: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        <Text style={styles.heading} accessibilityRole="header">{title}</Text>
        {link ? (
          <Pressable onPress={onLink} accessibilityRole="link" style={styles.linkBtn}><Text style={styles.link}>{link}</Text></Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>{children}</ScrollView>
    </View>
  );
}

export function FreshBarks({ barks }: { barks: CityPost[] }) {
  const now = Date.now();
  if (barks.length === 0) return null;
  return (
    <Strip title="Fresh barks" link="See all" onLink={() => router.push({ pathname: '/(tabs)/pack', params: { view: 'feed', filter: 'all' } })}>
      {barks.map((post) => {
        const tone = TAG_COLORS[TYPE_TONE[post.template]];
        const left = tagTime(post.expiresAtMs, now);
        return (
          <Pressable
            key={post.id}
            style={[styles.card, styles.bark]}
            accessibilityRole="link"
            onPress={() => {
              trackEvent('discover_fresh_bark_click');
              router.push({ pathname: '/pack/post/[id]', params: { id: post.id } });
            }}
          >
            <Text style={[styles.band, { backgroundColor: tone.bg, color: tone.text }]} numberOfLines={1}>
              {POST_TEMPLATES[post.template].label}{left ? ` · ${left}` : ''}
            </Text>
            <Text style={styles.barkText} numberOfLines={2}>{post.text}</Text>
            <Text style={styles.author} numberOfLines={1}>{post.authorDogName}</Text>
          </Pressable>
        );
      })}
    </Strip>
  );
}

export function NewToys({ uid, dogName }: { uid: string; dogName: string }) {
  const { earned, go } = useCharms(uid);
  const [history, setHistory] = useState<BarkleHistory | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      readStoredJSON(progressKeys.barkleHistory(uid))
        .then((raw) => { if (active) setHistory(normalizeBarkle(raw)); })
        .catch(() => {});
      return () => { active = false; };
    }, [uid]),
  );

  const puzzle = puzzleNumberForDate();
  const streak = barkleStreak(history, puzzle).current;
  const { title, cards } = toyStrip(CHARMS, earned, barklePlayed(history, puzzle));
  const open = (toy: Charm) => {
    trackEvent('playroom_card_open', { feature: toy.id, via: 'discover' });
    go(toy);
  };

  return (
    <Strip title={title}>
      {cards.map((card) => {
        const label = card.kind === 'playroom' ? 'See the Playroom' : charmLabel(card.toy, dogName);
        const sub = card.kind !== 'barkle' ? null
          : card.done ? 'Back tomorrow' : streak > 0 ? `${streak}-day streak` : 'Today’s puzzle';
        const isNew = card.kind === 'toy' && card.isNew;
        return (
          <Pressable
            key={card.kind === 'playroom' ? 'playroom' : card.toy.id}
            style={[styles.card, styles.toy]}
            accessibilityRole="button"
            accessibilityLabel={[label, sub, isNew ? 'New' : null].filter(Boolean).join(', ')}
            onPress={() => (card.kind === 'playroom' ? router.push('/(tabs)/playroom') : open(card.toy))}
          >
            {isNew && <Text style={styles.new}>New</Text>}
            <Text style={styles.emoji}>{card.kind === 'playroom' ? '🎾' : card.toy.emoji}</Text>
            <Text style={styles.toyLabel} numberOfLines={3}>{label}</Text>
            {sub ? <Text style={styles.sub}>{sub}</Text> : null}
          </Pressable>
        );
      })}
    </Strip>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 20 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 32 },
  heading: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  link: { fontFamily: fonts.black, fontSize: 13, color: colors.ink, textDecorationLine: 'underline' },
  row: { gap: 10, paddingVertical: 4 },
  card: { backgroundColor: colors.paper, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, overflow: 'hidden' },
  bark: { width: 200 },
  band: { fontFamily: fonts.black, fontSize: 12, paddingHorizontal: 12, paddingVertical: 4 },
  barkText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink, paddingHorizontal: 12, paddingTop: 8 },
  author: { marginTop: 'auto', fontFamily: fonts.black, fontSize: 12, color: colors.brownMid, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8 },
  toy: { width: 112, minHeight: 100, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 10 },
  new: { position: 'absolute', top: 4, right: 4, fontFamily: fonts.black, fontSize: 10, color: colors.ink, backgroundColor: colors.primary, borderRadius: 8, paddingHorizontal: 6, overflow: 'hidden' },
  emoji: { fontSize: 26 },
  toyLabel: { fontFamily: fonts.black, fontSize: 13, lineHeight: 16, color: colors.ink, textAlign: 'center' },
  sub: { fontFamily: fonts.bold, fontSize: 11, color: colors.brownMid, textAlign: 'center' },
});
