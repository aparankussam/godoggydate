// The public replies under a Neighbarkhood post, and the box to add one. Rules
// live in shared/cityFeed.ts; reads and writes in lib/cityFeed.ts.

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Heading, Paper, PaperButton, Slip, type } from '../pack/kit';
import { ago, DogLink, DogPhoto } from './PostCard';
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
  const [justBlocked, setJustBlocked] = useState<string[]>([]); // hidden even if the reload fails
  const sendingRef = useRef(false); // state alone lets a same-frame double tap through

  useEffect(() => {
    let active = true; // a newer read, after a save, wins
    setFailed(false);
    const startedAt = Date.now();
    loadReplies(post.id, blocked, post.past)
      .then((rows) => {
        if (!active) return;
        setReplies(rows);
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

  /** One send or removal at a time. Re-reads afterwards, also after a refusal:
   *  the post may have ended, or the save may have landed. */
  async function change(save: () => Promise<string | null>, onSaved?: () => void) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setBusy(true);
    const error = await save();
    if (error) Alert.alert('That didn’t go through', error);
    else onSaved?.();
    const fresh = await loadPost(post.id).catch(() => undefined);
    sendingRef.current = false;
    setBusy(false);
    setVersion((v) => v + 1);
    if (fresh !== undefined) emitPostChanged(post.id, fresh && canSeePost(fresh, uid, Date.now()) ? fresh : null);
    onChanged(fresh ?? undefined);
  }

  function send(value: string) {
    // Clears the box only if it still holds what was sent.
    void change(() => replyCityPost(post.id, value), () => setText((now) => (now === value ? '' : now)));
  }

  const open = !post.closedAtMs && !post.claimed && isPostLive(post, Date.now());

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
            <DogLink uid={r.uid} name={name} hint={ago(r.createdAtMs)}>
              <DogPhoto dog={dog} />
              <View style={styles.grow}>
                <Text style={type.strong}>{name}</Text>
                <Text style={type.small}>{ago(r.createdAtMs)}</Text>
              </View>
            </DogLink>
            <Text style={type.body}>{r.text}</Text>
            {r.uid !== uid && (
              <View style={styles.row}>
                <PaperButton
                  small label={`Report or block ${name}’s human`} icon="flag"
                  onPress={() => openReportSheet(
                    { reporterId: uid, targetUserId: r.uid, source: 'cityfeed', postId: post.id, messageId: r.id },
                    {
                      name: `${name}’s human`,
                      onBlocked: () => {
                        setJustBlocked((ids) => [...ids, r.uid]);
                        // Blocking the poster hides the whole post.
                        const poster = r.uid === post.authorUid;
                        if (poster) emitPostChanged(post.id, null);
                        onChanged(poster ? null : undefined);
                      },
                    },
                  )}
                />
                {/* A past post is read-only. */}
                {post.authorUid === uid && isPostShown(post, Date.now()) && (
                  <PaperButton
                    small label="Remove" disabled={busy} accessibilityLabel={`Remove ${name}’s reply`}
                    onPress={() => Alert.alert('Remove this reply?', undefined, [
                      { text: 'Not now', style: 'cancel' },
                      { text: 'Remove', style: 'destructive', onPress: () => void change(() => removeCityReply(post.id, r.id)) },
                    ])}
                  />
                )}
              </View>
            )}
          </View>
        );
      })}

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
  grow: { flex: 1, minWidth: 0 },
  input: {
    borderWidth: 2, borderColor: colors.ink, borderRadius: 12, backgroundColor: colors.cream,
    minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.bold, fontSize: 15, color: colors.ink,
  },
});
