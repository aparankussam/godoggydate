// mobile/components/discover/Strips.tsx
// Under Today's drop on the Discover landing: one fresh bark from the city and
// one Playroom toy, each with "See all". Mirrors web/components/discover/Strips.tsx.

import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { POST_TEMPLATES, type CityPost } from '../../../shared/cityFeed';
import { TAG_COLORS, TYPE_TONE, tagTime } from '../../../shared/postCards';
import { barklePlayed, oneToy, pickBark, seeAllBarks } from '../../../shared/discoverLanding';
import { puzzleNumberForDate } from '../../../shared/barkle';
import { barkleStreak, normalizeBarkle, progressKeys, type BarkleHistory } from '../../../shared/progress';
import { CHARMS, charmLabel, useCharms } from '../../lib/charms';
import { readStoredJSON } from '../../lib/progressSync';
import { trackEvent } from '../../lib/analytics';

function Section({ title, link, onLink, children }: { title: string; link: string; onLink: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{title}</Text>
        <Pressable onPress={onLink} accessibilityRole="link" accessibilityLabel={`${link}, ${title}`} style={styles.linkBtn}><Text style={styles.link}>{link}</Text></Pressable>
      </View>
      {children}
    </View>
  );
}

export function FreshBarks({ open, capped, uid }: { open: CityPost[]; capped: boolean; uid: string }) {
  const post = pickBark(open, uid);
  if (!post) return null;
  const tone = TAG_COLORS[TYPE_TONE[post.template]];
  const left = tagTime(post.expiresAtMs, Date.now());
  return (
    <Section title="Fresh barks" link={seeAllBarks(open.length, capped)} onLink={() => router.push({ pathname: '/(tabs)/pack', params: { view: 'feed', filter: 'all' } })}>
      <Pressable
        style={styles.card}
        accessibilityRole="link"
        onPress={() => {
          trackEvent('discover_fresh_bark_click');
          router.push({ pathname: '/pack/post/[id]', params: { id: post.id } });
        }}
      >
        <Text style={[styles.band, { backgroundColor: tone.bg, color: tone.text }]} numberOfLines={1}>
          {POST_TEMPLATES[post.template].label}{left ? ` · ${left}` : ''}
        </Text>
        <Text style={styles.barkText} numberOfLines={3}>{post.text}</Text>
        <Text style={styles.author} numberOfLines={1}>{post.authorDogName}</Text>
      </Pressable>
    </Section>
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
  const pick = oneToy(CHARMS, earned, barklePlayed(history, puzzle));
  if (!pick) return null;
  const streak = barkleStreak(history, puzzle).current;
  const label = charmLabel(pick.toy, dogName);
  const sub = pick.kind !== 'barkle' ? null : streak > 0 ? `${streak}-day streak` : 'Today’s puzzle';
  const isNew = pick.kind === 'toy';

  return (
    <Section title="New toys" link="See all" onLink={() => router.push('/(tabs)/playroom')}>
      <Pressable
        style={[styles.card, styles.toy]}
        accessibilityRole="button"
        accessibilityLabel={[label, sub, isNew ? 'New' : null].filter(Boolean).join(', ')}
        onPress={() => {
          trackEvent('playroom_card_open', { feature: pick.toy.id, via: 'discover' });
          go(pick.toy);
        }}
      >
        <Text style={styles.emoji}>{pick.toy.emoji}</Text>
        <View style={styles.toyText}>
          <Text style={styles.toyLabel} numberOfLines={2}>{label}</Text>
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
        </View>
        {isNew && <Text style={styles.new}>New</Text>}
      </Pressable>
    </Section>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 20 },
  // Wraps at large text sizes, so "See all" drops under the title instead of off the edge.
  headingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, minHeight: 32 },
  heading: { flexShrink: 1, fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  link: { fontFamily: fonts.black, fontSize: 13, color: colors.ink, textDecorationLine: 'underline' },
  card: { marginTop: 4, backgroundColor: colors.paper, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, overflow: 'hidden' },
  band: { fontFamily: fonts.black, fontSize: 12, paddingHorizontal: 12, paddingVertical: 4 },
  barkText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink, paddingHorizontal: 12, paddingTop: 8 },
  author: { fontFamily: fonts.black, fontSize: 12, color: colors.brownMid, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8 },
  toy: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  toyText: { flex: 1 },
  new: { fontFamily: fonts.black, fontSize: 11, color: colors.ink, backgroundColor: colors.primary, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  emoji: { fontSize: 28 },
  toyLabel: { fontFamily: fonts.black, fontSize: 15, lineHeight: 19, color: colors.ink },
  sub: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid },
});
