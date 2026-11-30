// One Neighbarkhood post: who wrote it, what it says, and its one-tap answers.
// Answer rules and wording live in shared/cityFeed.ts; reads and writes in
// lib/cityFeed.ts.

import { useEffect, useRef, useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/theme';
import { Glyph, Heading, Paper, PaperButton, Slip, Tag, type } from '../pack/kit';
import { ageLabel } from '../discover/DiscoverBits';
import { loadResponses, respondCityPost, updateCityPost } from '../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { openReportSheet } from '../../lib/reports';
import { applyResponse, POST_RESPONSES, POST_TEMPLATES, responseLine, timeLeft } from '../../../shared/cityFeed';
import type { CityPost, ResponseKind } from '../../../shared/cityFeed';
import { PLACE_CATEGORIES } from '../../../shared/places';

export interface PostCardProps {
  post: CityPost;
  /** The signed-in member. */
  uid: string;
  /** The author's dog from loadDogCards; without it the stored name shows. */
  dog?: PackDayAttendee;
  /** Pass a state-held set: a new one reloads the answers. */
  blocked: ReadonlySet<string>;
  /** With a post: its counts changed, so replace it. Without: it was claimed,
   *  deleted or its author blocked, so reload (including the blocked set). */
  onChanged: (updated?: CityPost) => void;
  /** Adds the "Who's in" list under the card (the post screen). */
  showWho?: boolean;
}

type Answers = Awaited<ReturnType<typeof loadResponses>>;

function ago(ms: number): string {
  const mins = Math.max(1, Math.round((Date.now() - ms) / 60000));
  if (mins < 60) return `${mins}m ago`;
  return mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
}

function DogPhoto({ dog }: { dog?: PackDayAttendee }) {
  return dog?.photo
    ? <Image source={{ uri: dog.photo }} style={styles.photo} accessibilityLabel={`Photo of ${dog.name}`} />
    : <View style={[styles.photo, styles.noPhoto]}><Glyph name="paw" size={24} /></View>;
}

export default function PostCard({ post, uid, dog, blocked, onChanged, showWho }: PostCardProps) {
  const options = POST_RESPONSES[post.template] ?? [];
  const [counts, setCounts] = useState(post.responseCounts);
  const [answers, setAnswers] = useState<Answers | null>(null); // null until read
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [cards, setCards] = useState<PackDayAttendee[]>([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // state alone lets a same-frame double tap through
  const taps = useRef(0); // a read started before a tap must not overwrite it

  useEffect(() => setCounts(post.responseCounts), [post]);

  useEffect(() => {
    if (!POST_RESPONSES[post.template]?.length) return undefined;
    let active = true;
    const at = taps.current;
    setLoadFailed(false);
    loadResponses(post, uid, blocked)
      .then((r) => { if (active && at === taps.current) setAnswers(r); })
      .catch((e) => { console.warn('Failed to load answers:', e); if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [post, uid, blocked, retry]);

  const names = (answers?.names ?? []).filter((n) => !blocked.has(n.uid));
  const answerUids = names.map((n) => n.uid).join(',');
  useEffect(() => {
    if (!answerUids) return undefined;
    let active = true;
    void loadDogCards(answerUids.split(',')).then((rows) => { if (active) setCards(rows); });
    return () => { active = false; };
  }, [answerUids]);

  const template = POST_TEMPLATES[post.template];
  if (!template || blocked.has(post.authorUid)) return null;

  const own = post.authorUid === uid;
  const dogName = dog?.name ?? post.authorDogName;
  const facts = dog ? [dog.profile.breed, ageLabel(dog.profile.age)].filter(Boolean).join(' · ') : '';
  const mine = answers?.mine ?? null;
  const cardFor = (id: string) => cards.find((c) => c.uid === id);

  async function answer(kind: ResponseKind) {
    if (!answers || savingRef.current) return;
    savingRef.current = true;
    taps.current += 1;
    setSaving(true);
    const next = answers.mine === kind ? null : kind;
    const nextCounts = applyResponse(counts, answers.mine, next);
    const others = answers.names.filter((n) => n.uid !== uid);
    const everyoneSees = options.find((o) => o.kind === next)?.visibility === 'everyone';
    setCounts(nextCounts);
    setAnswers({ mine: next, names: next && everyoneSees ? [...others, { uid, kind: next }] : others });
    const error = await respondCityPost(post.id, next);
    savingRef.current = false;
    setSaving(false);
    if (error) {
      setCounts(counts);
      setAnswers(answers);
      Alert.alert('That didn’t go through', error);
    } else {
      onChanged({ ...post, responseCounts: nextCounts });
    }
  }

  async function close(action: 'claim' | 'delete') {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await updateCityPost(post.id, action);
      onChanged();
    } catch {
      Alert.alert('That didn’t go through', 'Please try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Paper style={styles.card}>
        <View style={styles.author}>
          <DogPhoto dog={dog} />
          <View style={styles.grow}>
            <Text style={type.strong}>{dogName}</Text>
            {!!facts && <Text style={type.soft}>{facts}</Text>}
          </View>
        </View>
        <View style={styles.row}>
          <Tag label={template.label} />
          {post.category && PLACE_CATEGORIES[post.category] && <Tag label={PLACE_CATEGORIES[post.category].label} />}
          <Text style={type.small}>{ago(post.createdAtMs)} · {post.claimed ? 'claimed' : timeLeft(post.expiresAtMs, Date.now())}</Text>
        </View>
        <Text style={type.body}>{post.text}</Text>
        {!!post.place && (
          <View style={styles.place}>
            <Glyph name="map-marker" size={18} />
            <Text style={[type.soft, styles.grow]}>{post.place}</Text>
          </View>
        )}
        {options.map((o) => {
          // Names only for 'in', the one answer everyone may see.
          const inNames = o.kind === 'in' ? names.filter((n) => n.kind === 'in').flatMap((n) => cardFor(n.uid)?.name ?? []) : [];
          const line = responseLine(o.kind, counts[o.kind] ?? 0, inNames);
          return line ? <Text key={o.kind} style={type.strong} accessibilityLiveRegion="polite">{line}</Text> : null;
        })}
        {loadFailed && !answers && (
          <>
            <Slip tone="error">We couldn’t load the answers.</Slip>
            <PaperButton small label="Try again" icon="refresh" onPress={() => setRetry((n) => n + 1)} />
          </>
        )}
        <View style={styles.row}>
          {/* A claimed post takes no new answers, but yours can still be removed. */}
          {!own && options.filter((o) => !post.claimed || mine === o.kind).map((o) => (
            <PaperButton
              key={o.kind} small label={o.label} selected={mine === o.kind}
              icon={mine === o.kind ? 'check' : undefined}
              disabled={!answers || saving} onPress={() => void answer(o.kind)}
            />
          ))}
          {own ? (
            <>
              {post.template === 'free_lend' && !post.claimed && (
                <PaperButton small label="Mark claimed" disabled={saving} onPress={() => void close('claim')} />
              )}
              <PaperButton small label="Delete" disabled={saving} onPress={() => void close('delete')} />
            </>
          ) : (
            <PaperButton
              small label="Report or block" icon="flag"
              accessibilityLabel={`Report or block ${dogName}’s human`}
              onPress={() => openReportSheet(
                { reporterId: uid, targetUserId: post.authorUid, source: 'cityfeed', postId: post.id },
                { name: `${dogName}’s human`, onBlocked: () => onChanged() },
              )}
            />
          )}
        </View>
      </Paper>

      {showWho && names.length > 0 && (
        <Paper style={styles.card}>
          <Heading size={20}>Who’s in</Heading>
          {names.map((n) => {
            const row = cardFor(n.uid);
            return (
              <View key={n.uid} style={styles.author}>
                <DogPhoto dog={row} />
                <View style={styles.grow}>
                  <Text style={type.strong}>{row?.name ?? 'A neighbor’s dog'}</Text>
                  <Text style={type.soft}>{options.find((o) => o.kind === n.kind)?.label}</Text>
                </View>
              </View>
            );
          })}
        </Paper>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14, marginBottom: 14 },
  card: { gap: 10 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  photo: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: colors.ink },
  noPhoto: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.creamDark },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
