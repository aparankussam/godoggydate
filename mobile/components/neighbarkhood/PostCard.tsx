// One Neighbarkhood post: who wrote it, what it says, its one-tap answers and its
// poster's next step, with everything rarer behind "⋯"; once closed, the outcome
// and Cheer. `compact` is the shorter card on the home and in My Barks.
// Answer rules and wording live in shared/cityFeed.ts; reads and writes in
// lib/cityFeed.ts.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '../../constants/theme';
import { Glyph, Heading, Paper, PaperButton, Slip, Tag, type } from '../pack/kit';
import { ageLabel } from '../discover/DiscoverBits';
import ActionSheet, { type ActionItem } from './ActionSheet';
import {
  emitPostChanged, loadChat, loadPost, loadResponses, replyWithSpot, respondCityPost, updateCityPost,
} from '../../lib/cityFeed';
import { listMyPlaceTags, type MyPlaceTag } from '../../lib/places';
import { loadDogCards, packDayErrorMessage, type PackDayAttendee } from '../../lib/packDay';
import { getBlockedUserIds } from '../../lib/blocks';
import { openReportSheet } from '../../lib/reports';
import {
  applyResponse, canSeePost, cardActions, closeOutcome, ENDINGS, isPostLive, isPostShown, latestActivity, pickLabel,
  postOutcomeLine, POST_RESPONSES, POST_TEMPLATES, responseLabel, responseLine, shorten, takesNoAnswers, timeLeft, walkDayTime,
  walkWhen, briefLine,
} from '../../../shared/cityFeed';
import type { CityChat, CityPost, EndingAction, MenuAction, ResponseKind } from '../../../shared/cityFeed';
import { PLACE_CATEGORIES } from '../../../shared/places';

export interface PostCardProps {
  post: CityPost;
  /** The signed-in member. */
  uid: string;
  /** The author's dog from loadDogCards; without it the stored name shows. */
  dog?: PackDayAttendee;
  /** Pass a state-held set: a new one reloads the answers. */
  blocked: ReadonlySet<string>;
  /** With a post: it changed, so replace it. Without: it was deleted, found gone
   *  or its author blocked, so reload (including the blocked set). */
  onChanged: (updated?: CityPost) => void;
  /** The post screen: adds the "Who's in" list and drops the Reply / See replies button. */
  showWho?: boolean;
  /** Home and My Barks: a one-line header, two lines of text and no photo. */
  compact?: boolean;
}

type Answers = Awaited<ReturnType<typeof loadResponses>>;

export function ago(ms: number): string {
  const mins = Math.max(1, Math.round((Date.now() - ms) / 60000));
  if (mins < 60) return `${mins}m ago`;
  return mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
}

export function DogPhoto({ dog }: { dog?: PackDayAttendee }) {
  return dog?.photo
    ? <Image source={{ uri: dog.photo }} style={styles.photo} accessibilityLabel={`Photo of ${dog.name}`} />
    : <View style={[styles.photo, styles.noPhoto]}><Glyph name="paw" size={24} /></View>;
}

export function openDogCard(uid: string) {
  router.push({ pathname: '/pack/dog/[uid]', params: { uid } });
}

/** A dog's photo and name, tappable to open its card. */
export function DogLink({ uid, name, hint, children }: { uid: string; name: string; hint?: string; children: ReactNode }) {
  return (
    <Pressable
      style={styles.author} accessibilityRole="button" accessibilityLabel={`${name}’s dog card`} accessibilityHint={hint}
      onPress={() => openDogCard(uid)}
    >
      {children}
    </Pressable>
  );
}

/** The confirm dialog every ending goes through. */
export function confirmEnding(action: EndingAction, run: () => void) {
  Alert.alert(ENDINGS[action].title, ENDINGS[action].body, [
    { text: 'Not now', style: 'cancel' },
    { text: ENDINGS[action].confirm, style: action === 'delete' ? 'destructive' : 'default', onPress: run },
  ]);
}

export default function PostCard({ post, uid, dog, blocked, onChanged, showWho, compact }: PostCardProps) {
  const options = POST_RESPONSES[post.template] ?? [];
  const [counts, setCounts] = useState(post.responseCounts);
  const [answers, setAnswers] = useState<Answers | null>(null); // null until read
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [cards, setCards] = useState<PackDayAttendee[]>([]);
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState(false); // the ⋯ sheet is open
  const [gone, setGone] = useState(false); // deleted or blocked: hidden even if the reload fails
  const [chat, setChat] = useState<CityChat | null>(null); // the poster's current pick
  const [spots, setSpots] = useState<MyPlaceTag[] | null>(null); // the "We go to…" choices; null while shut
  const [finding, setFinding] = useState(false);
  const savingRef = useRef(false); // state alone lets a same-frame double tap through
  const saves = useRef(0); // bumped as a save starts and ends: reads begun before either are stale
  const latestPost = useRef(post); // a reload during a save may replace the prop

  useEffect(() => {
    latestPost.current = post;
    if (!savingRef.current) setCounts(post.responseCounts);
  }, [post]);

  // Only its author still sees it: read-only, with no meeting place or walk time.
  const past = !isPostShown(post, Date.now());

  useEffect(() => {
    // A closed post takes Cheer, whatever its template.
    if (past || (!post.closedAtMs && !POST_RESPONSES[post.template]?.length)) return undefined;
    let active = true;
    const at = saves.current;
    setLoadFailed(false);
    loadResponses(post, uid, blocked)
      .then((r) => { if (active && at === saves.current && !savingRef.current) setAnswers(r); })
      .catch((e) => { console.warn('Failed to load answers:', e); if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [post, past, uid, blocked, retry]);

  // The post never names who was picked; only the chat does, and only its members read it.
  const pickedChatId = post.authorUid === uid && !past && !post.closedAtMs && post.pickedAtMs > 0 ? post.chatId : undefined;
  useEffect(() => {
    if (!pickedChatId) return undefined;
    let active = true;
    void loadChat(pickedChatId).then((row) => { if (active) setChat(row); });
    return () => { active = false; };
  }, [pickedChatId, post]);

  const names = (answers?.names ?? []).filter((n) => !blocked.has(n.uid));
  const answerUids = names.map((n) => n.uid).join(',');
  useEffect(() => {
    if (!answerUids) return undefined;
    let active = true;
    void loadDogCards(answerUids.split(',')).then((rows) => { if (active) setCards(rows); });
    return () => { active = false; };
  }, [answerUids]);

  const template = POST_TEMPLATES[post.template];
  if (gone || !template || blocked.has(post.authorUid)) return null;

  const own = post.authorUid === uid;
  const dogName = dog?.name ?? post.authorDogName;
  const facts = dog ? [dog.profile.breed, ageLabel(dog.profile.age)].filter(Boolean).join(' · ') : '';
  const mine = answers?.mine ?? null;
  const cardFor = (id: string) => cards.find((c) => c.uid === id);

  const closed = post.closedAtMs > 0;
  // Null when the newest replier is blocked, which hides the count.
  const activity = latestActivity(post, blocked);
  const cheers = responseLine('cheer', counts.cheer ?? 0, []);
  // A picked Found a Dog still takes "Might be mine", so it isn't shown as claimed.
  const claimed = takesNoAnswers(post);
  // Hidden until read, and never names a blocked member.
  const picked = chat && chat.id === pickedChatId && !blocked.has(chat.pickedUid) ? chat : null;
  const pickAgain = () => router.push({ pathname: '/pack/pick/[id]', params: { id: post.id } });
  const openPost = () => router.push({ pathname: '/pack/post/[id]', params: { id: post.id } });
  const { next, more } = cardActions({ post, own, past, picked: !!picked });
  // The count includes blocked members' replies, so with any block it isn't shown.
  const count = activity && blocked.size === 0 ? post.replyCount : 0;
  const replyLabel = count > 0 ? `${count} ${count === 1 ? 'reply' : 'replies'}` : closed || past ? 'See replies' : 'Reply';

  function startSave() {
    savingRef.current = true;
    saves.current += 1;
    setSaving(true);
  }

  function endSave() {
    savingRef.current = false;
    saves.current += 1;
    setSaving(false);
  }

  function publish(next: CityPost) {
    emitPostChanged(next.id, next);
    onChanged(next);
  }

  function drop() {
    setGone(true);
    emitPostChanged(post.id, null);
    onChanged();
  }

  /** After a refusal: the post may have changed, or the save may have landed. Ends the save. */
  async function resync() {
    // The refusal may be a new block, which the list's blocked set predates.
    const [fresh, hidden] = await Promise.all([loadPost(post.id).catch(() => undefined), getBlockedUserIds(uid)]);
    endSave();
    setRetry((n) => n + 1);
    if (hidden.has(post.authorUid) || fresh === null || (fresh && !canSeePost(fresh, uid, Date.now()))) drop();
    else if (fresh) publish(fresh);
  }

  async function answer(kind: ResponseKind) {
    if (!answers || savingRef.current) return;
    startSave();
    const next = answers.mine === kind ? null : kind;
    const nextCounts = applyResponse(counts, answers.mine, next);
    const others = answers.names.filter((n) => n.uid !== uid);
    const everyoneSees = options.find((o) => o.kind === next)?.visibility === 'everyone';
    setCounts(nextCounts);
    setAnswers({ mine: next, names: next && everyoneSees ? [...others, { uid, kind: next }] : others });
    const error = await respondCityPost(post.id, next);
    if (error) {
      setCounts(counts);
      setAnswers(null); // unknown until read again
      Alert.alert('That didn’t go through', error);
      await resync();
    } else {
      endSave();
      publish({ ...latestPost.current, responseCounts: nextCounts });
    }
  }

  async function end(action: EndingAction) {
    if (savingRef.current) return;
    startSave();
    try {
      await updateCityPost(post.id, action, pickedChatId);
    } catch (error) {
      Alert.alert('That didn’t go through', packDayErrorMessage(error, 'Please try again.'));
      await resync();
      return;
    }
    if (action === 'delete') {
      endSave();
      drop();
      return;
    }
    const fresh = await loadPost(post.id).catch(() => undefined);
    endSave();
    if (fresh === null) {
      drop();
      return;
    }
    const now = Date.now();
    // Unreadable: show what the server writes for this ending.
    publish(fresh ?? {
      ...latestPost.current, claimed: true, closedAtMs: now, expiresAtMs: now, activityAtMs: now,
      outcome: closeOutcome(post.template, action) ?? 'closed',
    });
  }

  async function toggleSpots() {
    if (spots) { setSpots(null); return; }
    setFinding(true);
    try {
      const tags = await listMyPlaceTags(uid);
      // A request without a category takes any of your spots.
      setSpots(post.category ? tags.filter((t) => t.category === post.category) : tags);
    } catch (error) {
      console.warn('Failed to load spots:', error);
      Alert.alert('That didn’t go through', 'We couldn’t load your spots. Please try again.');
    }
    setFinding(false);
  }

  async function sendSpot(placeId: string) {
    if (savingRef.current) return;
    startSave();
    setSpots(null);
    const error = await replyWithSpot(post.id, placeId);
    if (error) Alert.alert('That didn’t go through', error);
    await resync(); // shows the new reply, or what changed
  }

  function confirmSpot(tag: MyPlaceTag) {
    Alert.alert(`Reply “We go to ${tag.name}”?`, 'Neighbors will see that you go here.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Post reply', onPress: () => void sendSpot(tag.placeId) },
    ]);
  }

  function menuItem(action: MenuAction): ActionItem {
    if (action === 'report') {
      const name = `${dogName}’s human`;
      return {
        key: action, label: `Report or block ${name}`, icon: 'flag', danger: true,
        onPress: () => openReportSheet({ reporterId: uid, targetUserId: post.authorUid, source: 'cityfeed', postId: post.id }, { name, onBlocked: drop }),
      };
    }
    if (action === 'repick') return { key: action, label: 'Pick someone else', icon: 'hand-pointing-right', onPress: pickAgain };
    return {
      key: action, label: ENDINGS[action].label, danger: action === 'delete',
      icon: action === 'delete' ? 'trash-can-outline' : 'check',
      onPress: () => confirmEnding(action, () => void end(action)),
    };
  }

  const when = !past && post.template === 'walk_buddy' ? walkWhen(post, Date.now()) : '';
  // A walk posted without a note has its day and time as text; the line above says
  // it, and a past post hides it.
  const note = (when || past) && post.text === walkDayTime(post.localDate ?? '', post.localTime ?? '') ? '' : post.text;
  const text = (
    <>
      {!!when && <Text style={type.strong} numberOfLines={compact ? 2 : undefined}>{post.place ? `${when} · ${post.place}` : when}</Text>}
      {!!note && <Text style={type.body} numberOfLines={compact ? 2 : undefined}>{note}</Text>}
      {!compact && !!post.photoUrl && (
        <Image
          source={{ uri: post.photoUrl }} style={styles.postPhoto}
          accessible accessibilityLabel={`Photo: ${shorten(post.text, 40)}`}
        />
      )}
    </>
  );
  const age = closed ? `Closed ${ago(post.closedAtMs)}`
    : past ? `Ended ${ago(post.expiresAtMs)}`
      : compact ? (claimed ? 'claimed' : timeLeft(post.expiresAtMs, Date.now()))
        : `${ago(post.createdAtMs)} · ${claimed ? 'claimed' : timeLeft(post.expiresAtMs, Date.now())}`;
  // Your own compact card is headed by what you wrote instead of your dog's name. The
  // heading is all it shows, so a walk's time and place go in it too.
  const ownTitle = briefLine(when, post.place, note) || template.label;

  return (
    <View style={styles.wrap}>
      <Paper style={styles.card}>
        {closed && (
          <>
            <View style={styles.strip}>
              <Text style={type.strong}>{postOutcomeLine(post, blocked)}</Text>
            </View>
            {!!cheers && <Text style={type.strong} accessibilityLiveRegion="polite">{cheers}</Text>}
            {!compact && text}
          </>
        )}
        {compact ? (
          <Pressable style={({ pressed }) => [styles.head, pressed && styles.pressed]} onPress={openPost} accessibilityRole="button" accessibilityHint="Opens the post">
            {!own && <DogPhoto dog={dog} />}
            <View style={styles.grow}>
              <View style={styles.headLine}>
                <Text style={[type.strong, styles.headTitle]} numberOfLines={own ? 2 : 1}>{own ? ownTitle : dogName}</Text>
                <Text style={type.small}>{template.label} · {age}</Text>
              </View>
              {!own && text}
            </View>
          </Pressable>
        ) : (
          <>
            <DogLink uid={post.authorUid} name={dogName} hint={facts || undefined}>
              <DogPhoto dog={dog} />
              <View style={styles.grow}>
                <Text style={type.strong}>{dogName}</Text>
                {!!facts && <Text style={type.soft}>{facts}</Text>}
              </View>
            </DogLink>
            <View style={styles.row}>
              <Tag label={template.label} />
              {post.category && PLACE_CATEGORIES[post.category] && <Tag label={PLACE_CATEGORIES[post.category].label} />}
              <Text style={type.small}>{age}</Text>
            </View>
            {!closed && text}
          </>
        )}
        {!past && !!post.place && !when && (
          <View style={styles.place}>
            <Glyph name="map-marker" size={18} />
            <Text style={[type.soft, styles.grow]} numberOfLines={compact ? 1 : undefined}>{post.place}</Text>
          </View>
        )}
        {!closed && options.map((o) => {
          // Names only for 'in', the one answer everyone may see.
          const inNames = o.kind === 'in' ? names.filter((n) => n.kind === 'in').flatMap((n) => cardFor(n.uid)?.name ?? []) : [];
          const line = responseLine(o.kind, counts[o.kind] ?? 0, inNames, post.swap);
          return line ? <Text key={o.kind} style={type.strong} accessibilityLiveRegion="polite">{line}</Text> : null;
        })}
        {loadFailed && !answers && (
          <>
            <Slip tone="error">We couldn’t load the answers.</Slip>
            <PaperButton small label="Try again" icon="refresh" onPress={() => setRetry((n) => n + 1)} />
          </>
        )}
        {picked && <Text style={type.strong}>You picked {picked.pickedDogName}</Text>}
        <View style={styles.row}>
          {/* Where new answers are refused, yours can still be removed. */}
          {!own && !closed && !past && options.filter((o) => !takesNoAnswers(post) || mine === o.kind).map((o) => (
            <PaperButton
              key={o.kind} small label={responseLabel(post, o.kind)} selected={mine === o.kind}
              icon={mine === o.kind ? 'check' : undefined}
              disabled={!answers || saving} onPress={() => void answer(o.kind)}
            />
          ))}
          {!own && !closed && post.template === 'recommend' && !post.claimed && isPostLive(post, Date.now()) && (
            <PaperButton
              small label="We go to…" icon="map-marker-outline" expanded={!!spots} busy={finding} disabled={saving}
              onPress={() => void toggleSpots()}
            />
          )}
          {!own && closed && (
            <PaperButton
              small label="Cheer" selected={mine === 'cheer'} icon={mine === 'cheer' ? 'check' : undefined}
              disabled={!answers || saving} onPress={() => void answer('cheer')}
            />
          )}
          {next === 'chat' && picked && (
            <PaperButton
              small label="Open chat" icon="chat-outline"
              onPress={() => router.push({ pathname: '/pack/chats/[id]', params: { id: picked.id } })}
            />
          )}
          {next === 'pick' && (
            <PaperButton small label={pickLabel(post.template)} icon="hand-pointing-right" disabled={saving} onPress={pickAgain} />
          )}
          {next && next !== 'chat' && next !== 'pick' && (
            <PaperButton small label={ENDINGS[next].label} disabled={saving} onPress={() => confirmEnding(next, () => void end(next))} />
          )}
          {/* Together, so ⋯ never wraps onto a line of its own. */}
          <View style={styles.tail}>
            {!showWho && ((!closed && !past) || post.replyCount > 0) && (
              <PaperButton small label={replyLabel} icon="comment-outline" onPress={openPost} />
            )}
            <PaperButton small label="⋯" accessibilityLabel="More options" disabled={saving} onPress={() => setMenu(true)} style={styles.more} />
          </View>
        </View>
        {spots && !closed && (spots.length > 0 ? (
          <View style={styles.row}>
            {spots.map((tag) => (
              <PaperButton
                key={tag.placeId} small label={tag.name} accessibilityLabel={`We go to ${tag.name}`}
                disabled={saving} onPress={() => confirmSpot(tag)}
              />
            ))}
          </View>
        ) : (
          <>
            <Text style={type.soft}>
              You haven’t added a {(post.category && PLACE_CATEGORIES[post.category]?.noun) || 'place'} yet.
            </Text>
            <PaperButton small label="Add a spot" icon="plus" onPress={() => router.push('/pack/city/recommend')} />
          </>
        ))}
      </Paper>
      <ActionSheet visible={menu} title={template.label} items={more.map(menuItem)} onClose={() => setMenu(false)} />

      {showWho && names.length > 0 && (
        <Paper style={styles.card}>
          <Heading size={20}>Who’s in</Heading>
          {names.map((n) => {
            const row = cardFor(n.uid);
            const name = row?.name ?? 'A neighbor’s dog';
            const said = responseLabel(post, n.kind) || undefined;
            return (
              <View key={n.uid}>
                <DogLink uid={n.uid} name={name} hint={said}>
                  <DogPhoto dog={row} />
                  <View style={styles.grow}>
                    <Text style={type.strong}>{name}</Text>
                    <Text style={type.soft}>{said}</Text>
                  </View>
                </DogLink>
                {n.uid !== uid && (
                  <PaperButton
                    small label="Report or block" icon="flag"
                    accessibilityLabel={`Report or block ${row?.name ?? 'this dog'}’s human`}
                    onPress={() => openReportSheet(
                      { reporterId: uid, targetUserId: n.uid, source: 'cityfeed', postId: post.id },
                      { name: `${row?.name ?? 'this dog'}’s human`, onBlocked: () => onChanged() },
                    )}
                  />
                )}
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
  strip: { backgroundColor: colors.kraft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  photo: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: colors.ink },
  noPhoto: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.creamDark },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  headLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  headTitle: { flexShrink: 1 },
  tail: { flexDirection: 'row', gap: 8, marginLeft: 'auto' },
  more: { minWidth: 44 },
  pressed: { opacity: 0.85 },
  postPhoto: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12, borderWidth: 2, borderColor: colors.ink },
});
