// One Neighbarkhood post: a dog header with its colored type tag, what it says,
// the main button (your answer, or the poster's next step) and an icon row:
// reaction, replies and "⋯". Once closed, the outcome and Cheer. `compact` is the shorter card on the home and in My Barks.
// Answer rules and wording live in shared/cityFeed.ts; reads and writes in
// lib/cityFeed.ts.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '../../constants/theme';
import { Glyph, Heading, Paper, PaperButton, PinkButton, Slip, Tag, type } from '../pack/kit';
import ActionSheet, { type ActionItem } from './ActionSheet';
import { ReplyPreview, WhosIn } from './FeedFaces';
import { ago, Avatar, IconAction, message, MoreButton, Tag as TypeTag } from './CardParts';
import { answerButtonText, REACTION_ICONS, rowCount, rowKind, splitAnswers, tagTime, TYPE_TONE } from '../../../shared/postCards';
import {
  emitPostChanged, loadChat, loadPost, loadResponses, respondCityPost, updateCityPost,
} from '../../lib/cityFeed';
import { loadDogCards, packDayErrorMessage, type PackDayAttendee } from '../../lib/packDay';
import { getBlockedUserIds } from '../../lib/blocks';
import { openReportSheet } from '../../lib/reports';
import {
  applyResponse, canSeePost, cardActions, cardAnswers, closeOutcome, ENDINGS, isPostShown, pickLabel,
  postOutcomeLine, POST_RESPONSES, POST_TEMPLATES, replyButtonLabel, responseLabel, responseLine, shorten, takesNoAnswers, walkDayTime,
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

export { ago }; // lives with the card pieces, so FeedFaces needn't import this file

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
  const savingRef = useRef(false); // state alone lets a same-frame double tap through
  // Set while an answer saves: a tap meanwhile shows at once and is sent after it (undefined: none).
  const answering = useRef<{ next?: ResponseKind | null } | null>(null);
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

  const names = (answers?.names ?? []).filter((n) => !blocked.has(n.uid) && responseLabel(post, n.kind));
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
  const mine = answers?.mine ?? null;
  const cardFor = (id: string) => cards.find((c) => c.uid === id);

  const closed = post.closedAtMs > 0;
  const cheers = responseLine('cheer', counts.cheer ?? 0, []);
  // A picked Found a Dog still takes "Might be mine", so it isn't shown as claimed.
  const claimed = takesNoAnswers(post);
  // Hidden until read, and never names a blocked member.
  const picked = chat && chat.id === pickedChatId && !blocked.has(chat.pickedUid) ? chat : null;
  const pickAgain = () => router.push({ pathname: '/pack/pick/[id]', params: { id: post.id } });
  const openPost = () => router.push({ pathname: '/pack/post/[id]', params: { id: post.id } });
  const { next, more } = cardActions({ post, own, past, picked: !!picked });
  const offered = cardAnswers({ post, own, past, mine });
  const { primary, menu: menuKinds } = splitAnswers(offered);
  const reaction = rowKind(post, own, primary);
  const countOf = (kind: ResponseKind) => rowCount(post.template, kind, own, counts);
  const replyCount = blocked.size ? 0 : post.replyCount; // the count includes replies a member with blocks may not see
  const barButton = { small: true, lines: 3, maxTextScale: 1.5 };

  /** `hold`: grey out the buttons until it ends. An answer doesn't: it shows at once. */
  function startSave(hold = true) {
    savingRef.current = true;
    saves.current += 1;
    if (hold) setSaving(true);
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

  /** Shown at once, saved in the background. Taps during a save are shown too,
   *  and only the last one is sent after it, so the button never waits. */
  async function answer(kind: ResponseKind) {
    // An ending in progress holds the card.
    if (!answers || (savingRef.current && !answering.current)) return;
    const next = answers.mine === kind ? null : kind;
    const others = answers.names.filter((n) => n.uid !== uid);
    const everyoneSees = options.find((o) => o.kind === next)?.visibility === 'everyone';
    setCounts(applyResponse(counts, answers.mine, next));
    setAnswers({ mine: next, names: next && everyoneSees ? [...others, { uid, kind: next }] : others });
    if (answering.current) {
      answering.current.next = next;
      return;
    }
    const queued: { next?: ResponseKind | null } = {};
    answering.current = queued;
    startSave(false);
    const before = { counts, mine: answers.mine };
    let sent = next;
    let error = await respondCityPost(post.id, sent);
    while (!error && queued.next !== undefined) {
      const want = queued.next;
      queued.next = undefined;
      if (want !== sent) {
        sent = want;
        error = await respondCityPost(post.id, sent);
      }
    }
    answering.current = null;
    if (error) {
      setCounts(before.counts);
      setAnswers(null); // unknown until read again
      Alert.alert('That didn’t go through', error);
      await resync();
    } else {
      endSave();
      publish({ ...latestPost.current, responseCounts: applyResponse(before.counts, before.mine, sent) });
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

  const answerItem = (kind: ResponseKind): ActionItem => ({
    key: kind,
    label: `${responseLabel(post, kind) || 'Remove my answer'}${mine === kind ? ', chosen' : ''}`,
    icon: mine === kind ? 'check' : REACTION_ICONS[kind],
    onPress: () => void answer(kind),
  });
  const pink = primary ? (
    <PinkButton
      {...barButton} label={answerButtonText(post, primary, countOf(primary) ?? 0)} selected={mine === primary}
      icon={mine === primary ? 'check' : undefined} amber={primary === 'seen'} style={styles.grow}
      disabled={!answers || saving} onPress={() => void answer(primary)}
    />
  ) : next === 'chat' && picked ? (
    <PinkButton
      {...barButton} label="Open chat" icon="chat-outline" style={styles.grow}
      onPress={() => router.push({ pathname: '/pack/chats/[id]', params: { id: picked.id } })}
    />
  ) : next === 'pick' ? (
    <PinkButton {...barButton} label={pickLabel(post.template)} style={styles.grow} disabled={saving} onPress={pickAgain} />
  ) : next && next !== 'chat' ? (
    <PinkButton {...barButton} label={ENDINGS[next].label} style={styles.grow} disabled={saving} onPress={() => confirmEnding(next, () => void end(next))} />
  ) : null;

  const when = !past && post.template === 'walk_buddy' ? walkWhen(post, Date.now()) : '';
  // A walk posted without a note has its day and time as text; the line above says
  // it, and a past post hides it.
  const note = (when || past) && post.text === walkDayTime(post.localDate ?? '', post.localTime ?? '') ? '' : post.text;
  const text = (
    <>
      {!!when && <Text style={type.strong} numberOfLines={compact ? 2 : undefined}>{post.place ? `${when} · ${post.place}` : when}</Text>}
      {!!note && <Text style={message} numberOfLines={compact ? 2 : undefined}>{note}</Text>}
      {!compact && !!post.photoUrl && (
        <Image
          source={{ uri: post.photoUrl }} style={styles.postPhoto}
          accessible accessibilityLabel={`Photo: ${shorten(post.text, 40)}`}
        />
      )}
    </>
  );
  const stamp = closed ? `Closed ${ago(post.closedAtMs)}`
    : past ? `Ended ${ago(post.expiresAtMs)}`
      : `${ago(post.createdAtMs)}${claimed ? ' · claimed' : ''}`;
  const meta = [dog?.profile.breed, stamp].filter(Boolean).join(' · ');
  const left = closed || past ? null : tagTime(post.expiresAtMs, Date.now());
  const tag = <TypeTag tone={TYPE_TONE[post.template]} label={left ? `${template.label} · ${left}` : template.label} />;
  const who = (
    <View style={styles.grow}>
      <Text style={type.strong} numberOfLines={1}>{dogName}</Text>
      <Text style={type.small} numberOfLines={2}>{meta}</Text>
    </View>
  );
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
          <Pressable style={({ pressed }) => [styles.compact, pressed && styles.pressed]} onPress={openPost} accessibilityRole="button" accessibilityHint="Opens the post">
            {own ? (
              <>
                <Text style={message} numberOfLines={2}>{ownTitle}</Text>
                <View style={styles.row}>{tag}<Text style={type.small}>{stamp}</Text></View>
              </>
            ) : (
              <>
                <View style={styles.header}>
                  <View style={styles.who}><Avatar src={dog?.photo} name={dogName} size={28} />{who}</View>
                  {tag}
                </View>
                {text}
              </>
            )}
          </Pressable>
        ) : (
          <>
            {/* The tag drops under the name when there is no room beside it. */}
            <View style={styles.header}>
              <View style={styles.who}>
                <DogLink uid={post.authorUid} name={dogName} hint={meta}>
                  <Avatar src={dog?.photo} name={dogName} size={40} />
                  {who}
                </DogLink>
              </View>
              {tag}
            </View>
            {post.category && PLACE_CATEGORIES[post.category] && <View style={styles.row}><Tag label={PLACE_CATEGORIES[post.category].label} /></View>}
            {!closed && text}
          </>
        )}
        {!past && !!post.place && !when && (
          <View style={styles.place}>
            <Glyph name="map-marker" size={18} />
            <Text style={[type.soft, styles.grow]} numberOfLines={compact ? 1 : undefined}>{post.place}</Text>
          </View>
        )}
        {!closed && options.filter((o) => own || o.kind === 'in' || o.kind === 'all_clear').map((o) => {
          if (o.kind === 'in') {
            // Faces and names only here: 'in' is the one answer everyone may see.
            const going = names.filter((n) => n.kind === 'in').flatMap((n) => cardFor(n.uid) ?? []);
            return <WhosIn key={o.kind} count={counts.in ?? 0} dogs={going} />;
          }
          const line = responseLine(o.kind, counts[o.kind] ?? 0, [], post.swap);
          return line ? <Text key={o.kind} style={type.strong} accessibilityLiveRegion="polite">{line}</Text> : null;
        })}
        {loadFailed && !answers && (
          <>
            <Slip tone="error">We couldn’t load the answers.</Slip>
            <PaperButton small label="Try again" icon="refresh" onPress={() => setRetry((n) => n + 1)} />
          </>
        )}
        {picked && <Text style={type.strong}>You picked {picked.pickedDogName}</Text>}
        {pink && <View style={styles.bar}>{pink}</View>}
        <View style={[styles.actions, !showWho && post.replyCount > 0 && styles.actionsAbove]}>
          {reaction && (
            <IconAction
              icon={REACTION_ICONS[reaction]} label={responseLabel(post, reaction) || 'Remove my answer'} count={countOf(reaction)}
              pressed={reaction === primary ? mine === reaction : undefined}
              disabled={reaction !== primary || !answers || saving} onPress={() => void answer(reaction)}
            />
          )}
          {!showWho && ((!closed && !past) || post.replyCount > 0) && (
            <IconAction icon="comment-outline" label={replyCount ? 'Replies' : replyButtonLabel(0, false, closed || past)} count={replyCount} onPress={openPost} />
          )}
          <MoreButton label={`More options for ${dogName}’s ${template.label}`} onPress={() => setMenu(true)} />
        </View>
        {!showWho && post.replyCount > 0 && <ReplyPreview post={post} blocked={blocked} />}
      </Paper>
      <ActionSheet visible={menu} title={template.label} items={[...(answers ? menuKinds.map(answerItem) : []), ...more.map(menuItem)]} onClose={() => setMenu(false)} />

      {showWho && names.length > 0 && (
        <Paper style={styles.card}>
          <Heading size={20}>Who’s in</Heading>
          {names.map((n) => {
            const row = cardFor(n.uid);
            const name = row?.name ?? 'A neighbor’s dog';
            const said = responseLabel(post, n.kind) || undefined;
            return (
              <View key={n.uid}>
                <View style={styles.header}>
                  <View style={styles.who}>
                    <DogLink uid={n.uid} name={name} hint={said}>
                      <DogPhoto dog={row} />
                      <View style={styles.grow}>
                        <Text style={type.strong}>{name}</Text>
                        <Text style={type.soft}>{said}</Text>
                      </View>
                    </DogLink>
                  </View>
                  {n.uid !== uid && (
                    <MoreButton
                      label={`Report or block ${row?.name ?? 'this dog'}’s human`}
                      onPress={() => openReportSheet(
                        { reporterId: uid, targetUserId: n.uid, source: 'cityfeed', postId: post.id },
                        { name: `${row?.name ?? 'this dog'}’s human`, onBlocked: () => onChanged() },
                      )}
                    />
                  )}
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
  strip: { backgroundColor: colors.kraft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  author: { flexGrow: 1, flexShrink: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  photo: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: colors.ink },
  noPhoto: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.creamDark },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  who: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 170 },
  compact: { gap: 6, minHeight: 44 },
  bar: { flexDirection: 'row', gap: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginHorizontal: -8, marginBottom: -8 },
  actionsAbove: { marginBottom: 0 },
  pressed: { opacity: 0.85 },
  postPhoto: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12, borderWidth: 2, borderColor: colors.ink },
});
