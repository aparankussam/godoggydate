// The public replies under a Neighbarkhood post, and the box to add one. Rules
// live in shared/cityFeed.ts; reads and writes in lib/cityFeed.ts.

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Heading, Paper, PaperButton, Slip, type } from '../pack/kit';
import { ago, DogLink } from './PostCard';
import ActionSheet, { type ActionItem } from './ActionSheet';
import { Avatar, message, MoreButton } from './CardParts';
import { emitPostChanged, loadPost, loadReplies, markTargetSeen, removeCityReply, replyCityPost } from '../../lib/cityFeed';
import { loadDogCards, type PackDayAttendee } from '../../lib/packDay';
import { openReportSheet } from '../../lib/reports';
import { canSeePost, CITY_FEED_LIMITS, isPostLive, isPostShown, QUICK_REPLIES, readUpTo, visibleAnswers } from '../../../shared/cityFeed';
import type { CityPost, CityReply } from '../../../shared/cityFeed';

export interface RepliesProps {
  post: CityPost;
  /** The signed-in member. */
  uid: string;
  /** Pass a state-held set: a new one reloads the replies. */
  blocked: ReadonlySet<string>;
  /** The member's dog profile is complete. */
  canReply: boolean;
  /** After a send, removal or block. With a post: as it reads now. Null: its
   *  poster was just blocked. Nothing: unread. Reload it and the blocked set. */
  onChanged: (post?: CityPost | null) => void;
}

export default function Replies({ post, uid, blocked, canReply, onChanged }: RepliesProps) {
  const [replies, setReplies] = useState<CityReply[] | null>(null); // null until read
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [cards, setCards] = useState<PackDayAttendee[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [menuFor, setMenuFor] = useState<{ reply: CityReply; name: string } | null>(null);
  const [justBlocked, setJustBlocked] = useState<string[]>([]); // hidden even if the reload fails
  const sendingRef = useRef(false); // state alone lets a same-frame double tap through
  const pendingRef = useRef<CityReply[]>([]); // sent but not saved yet: kept on screen through reloads
  const sendQueue = useRef<Promise<void>>(Promise.resolve()); // replies go out one at a time, in order
  const lastSend = useRef({ value: '', at: 0 });

  useEffect(() => {
    let active = true; // a newer read, after a save, wins
    setFailed(false);
    const startedAt = Date.now();
    loadReplies(post.id, blocked, post.past)
      .then((rows) => {
        if (!active) return;
        setReplies([...rows, ...pendingRef.current]);
        // Read only as far as what is on screen: a later reply stays new.
        markTargetSeen(post.id, readUpTo(startedAt, rows.map((r) => r.createdAtMs)));
      })
      .catch((e) => { console.warn('Failed to load replies:', e); if (active) setFailed(true); });
    return () => { active = false; };
  }, [post, blocked, version]);

  const shown = visibleAnswers(replies ?? [], new Set([...blocked, ...justBlocked]));
  const replierUids = [...new Set(shown.map((r) => r.uid))].join(',');
  useEffect(() => {
    if (!replierUids) return undefined;
    let active = true;
    void loadDogCards(replierUids.split(',')).then((rows) => { if (active) setCards(rows); });
    return () => { active = false; };
  }, [replierUids]);

  /** Re-reads after a save, also after a refusal: the post may have ended, or
   *  the save may have landed. The reply list first, so a read begun before the
   *  save can't hide a new reply. */
  async function refresh() {
    setVersion((v) => v + 1);
    const fresh = await loadPost(post.id).catch(() => undefined);
    if (fresh !== undefined) emitPostChanged(post.id, fresh && canSeePost(fresh, uid, Date.now()) ? fresh : null);
    onChanged(fresh ?? undefined);
  }

  /** One removal at a time. */
  async function change(save: () => Promise<string | null>) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setBusy(true);
    const error = await save();
    sendingRef.current = false;
    setBusy(false);
    if (error) Alert.alert('That didn’t go through', error);
    await refresh();
  }

  /** Shown at once and sent in the background, so the box is free for the next one. */
  function send(value: string) {
    // The box clears on the next render: a same-frame second tap would send it twice.
    const now = Date.now();
    if (lastSend.current.value === value && now - lastSend.current.at < 1000) return;
    lastSend.current = { value, at: now };
    const pending: CityReply = { id: `pending-${now}-${pendingRef.current.length}`, uid, dogName: 'You', text: value.trim(), createdAtMs: now };
    pendingRef.current = [...pendingRef.current, pending];
    setReplies((rows) => rows && [...rows, pending]);
    // Clears the box only if it still holds what was sent; a refusal puts it back.
    setText((t) => (t === value ? '' : t));
    sendQueue.current = sendQueue.current.then(async () => {
      const error = await replyCityPost(post.id, value);
      pendingRef.current = pendingRef.current.filter((r) => r.id !== pending.id);
      if (error) {
        setReplies((rows) => rows && rows.filter((r) => r.id !== pending.id));
        setText((t) => t || value);
        Alert.alert('That didn’t go through', error);
      }
      if (!pendingRef.current.length) await refresh(); // after the last send only
    }).catch((e) => console.warn('Reply send failed:', e));
  }

  const open = !post.closedAtMs && !post.claimed && isPostLive(post, Date.now());

  function menuItems({ reply, name }: { reply: CityReply; name: string }): ActionItem[] {
    const report: ActionItem = {
      key: 'report', label: `Report or block ${name}’s human`, icon: 'flag', danger: true,
      onPress: () => openReportSheet(
        { reporterId: uid, targetUserId: reply.uid, source: 'cityfeed', postId: post.id, messageId: reply.id },
        {
          name: `${name}’s human`,
          onBlocked: () => {
            setJustBlocked((ids) => [...ids, reply.uid]);
            // Blocking the poster hides the whole post.
            const poster = reply.uid === post.authorUid;
            if (poster) emitPostChanged(post.id, null);
            onChanged(poster ? null : undefined);
          },
        },
      ),
    };
    // A past post is read-only.
    if (post.authorUid !== uid || !isPostShown(post, Date.now())) return [report];
    return [report, {
      key: 'remove', label: 'Remove', icon: 'trash-can-outline', danger: true,
      onPress: () => Alert.alert('Remove this reply?', undefined, [
        { text: 'Not now', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => void change(() => removeCityReply(post.id, reply.id)) },
      ]),
    }];
  }

  return (
    <Paper style={styles.card}>
      <Heading size={20}>{shown.length > 0 ? `Replies (${shown.length})` : 'Replies'}</Heading>
      {failed && (
        <>
          <Slip tone="error">We couldn’t load the replies.</Slip>
          <PaperButton small label="Try again" icon="refresh" onPress={() => setVersion((v) => v + 1)} />
        </>
      )}
      {!replies && !failed && <ActivityIndicator color={colors.ink} />}
      {replies && shown.length === 0 && <Text style={type.soft}>No replies yet. Say something nice.</Text>}
      {shown.map((r) => {
        const dog = cards.find((c) => c.uid === r.uid);
        const name = dog?.name ?? r.dogName;
        return (
          <View key={r.id} style={styles.reply}>
            <View style={styles.head}>
              <View style={styles.grow}>
                <DogLink uid={r.uid} name={name} hint={ago(r.createdAtMs)}>
                  <Avatar src={dog?.photo} name={name} size={28} />
                  <View style={styles.grow}>
                    <Text style={type.strong}>{name}</Text>
                    <Text style={type.small}>{ago(r.createdAtMs)}</Text>
                  </View>
                </DogLink>
              </View>
              {/* Your own reply has nothing to offer here. */}
              {r.uid !== uid && <MoreButton label={`More options for ${name}’s reply`} onPress={() => setMenuFor({ reply: r, name })} />}
            </View>
            <Text style={message}>{r.text}</Text>
          </View>
        );
      })}
      <ActionSheet visible={!!menuFor} title="More options" items={menuFor ? menuItems(menuFor) : []} onClose={() => setMenuFor(null)} />

      {!open ? (
        <Text style={type.soft}>Replies are closed.</Text>
      ) : !canReply ? (
        <Text style={type.soft}>Finish your dog’s profile to reply.</Text>
      ) : (
        <>
          {post.template === 'walk_buddy' && (
            <View style={styles.row}>
              {QUICK_REPLIES.map((q) => <PaperButton key={q} small label={q} disabled={busy} onPress={() => send(q)} />)}
            </View>
          )}
          <TextInput
            style={styles.input} value={text} onChangeText={setText} multiline
            maxLength={CITY_FEED_LIMITS.maxTextLength} placeholder="Write a reply" placeholderTextColor={colors.brownMid}
            accessibilityLabel="Write a reply"
          />
          <Text style={type.small}>{text.length}/{CITY_FEED_LIMITS.maxTextLength}</Text>
          <PaperButton small label="Send" busy={busy} disabled={!text.trim()} onPress={() => send(text)} />
        </>
      )}
    </Paper>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  reply: { gap: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  input: {
    borderWidth: 2, borderColor: colors.ink, borderRadius: 12, backgroundColor: colors.cream,
    minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.bold, fontSize: 15, color: colors.ink,
  },
});
