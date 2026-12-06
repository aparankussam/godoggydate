// "Howls (N)" on a place's page: All/Wags/Growls, then what voters wrote, most
// upvoted first, each with an upvote, one level of replies, report, dispute, and
// the author's edit and delete.

import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../../constants/theme';
import { Heading, Paper, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import ActionSheet, { type ActionItem } from '../neighbarkhood/ActionSheet';
import { Avatar, IconAction, message, MoreButton, Tag } from '../neighbarkhood/CardParts';
import { ago } from '../neighbarkhood/PostCard';
import { formStyles } from '../neighbarkhood/templates';
import Sheet from './Sheet';
import { confirmDeleteVote } from './VoteSheet';
import {
  deleteHowlReply, disputeHowl, hasUpvoted, listHowls, listReplies, replyToHowl, upvoteHowl, type Howl, type HowlReply,
} from '../../lib/spots';
import { placeErrorMessage } from '../../lib/places';
import { openReportSheet } from '../../lib/reports';
import { EDIT_PREFIX, REPLY_MAX, validateHowl, type Vote } from '../../../shared/spots';

type HowlFilter = 'all' | Vote;
const FILTERS: { id: HowlFilter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'wag', label: 'Wags' }, { id: 'growl', label: 'Growls' },
];

interface Shared {
  uid: string;
  blocked: ReadonlySet<string>;
  /** A finished dog profile: may upvote and reply. */
  canTalk: boolean;
  /** The author's own howl, to change. */
  onEdit: (howl: Howl) => void;
  /** A vote was deleted: the counts have changed. */
  onChanged: () => void;
}

interface Props extends Shared {
  spotId: string;
  /** A new one reads the howls again. */
  version: number;
}

export default function HowlList({ spotId, version, ...shared }: Props) {
  const { blocked } = shared;
  const [howls, setHowls] = useState<Howl[] | null>(null);
  const [filter, setFilter] = useState<HowlFilter>('all');
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setError(false);
    listHowls(spotId, blocked)
      .then((found) => { if (active) setHowls(found); })
      .catch((e) => { console.warn('Failed to load howls:', e); if (active) setError(true); });
    return () => { active = false; };
  }, [spotId, blocked, version, retry]);

  const shown = (howls ?? []).filter((h) => filter === 'all' || h.vote === filter);
  return (
    <View style={styles.list}>
      <Heading size={20}>{howls ? `Howls (${howls.length})` : 'Howls'}</Heading>
      {error && (
        <>
          <Slip tone="error">We couldn’t load these howls.</Slip>
          <PaperButton small label="Try again" icon="refresh" onPress={() => setRetry((n) => n + 1)} />
        </>
      )}
      {!howls && !error && <Text style={type.soft}>Loading howls…</Text>}
      {howls?.length === 0 && <Text style={type.soft}>No howls yet.</Text>}
      {!!howls?.length && (
        <View style={styles.buttons}>
          {FILTERS.map((f) => (
            <PaperButton
              key={f.id} small label={f.label} accessibilityLabel={`Show ${f.label.toLowerCase()} howls`}
              selected={filter === f.id} onPress={() => setFilter(f.id)}
            />
          ))}
        </View>
      )}
      {!!howls?.length && shown.length === 0 && <Text style={type.soft}>No {filter} howls yet.</Text>}
      {shown.map((h) => <HowlCard key={`${h.id}.${version}`} howl={h} {...shared} />)}
    </View>
  );
}

function HowlCard({ howl, uid, blocked, canTalk, onEdit, onChanged }: Shared & { howl: Howl }) {
  const own = howl.uid === uid;
  const [upvoted, setUpvoted] = useState<boolean | null>(null); // null until read
  const [upvotes, setUpvotes] = useState(howl.upvotes);
  const [replies, setReplies] = useState<HowlReply[] | null>(null); // null while shut
  const [replyCount, setReplyCount] = useState(howl.replyCount);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [menuFor, setMenuFor] = useState<HowlReply | null>(null); // a reply's "⋯"
  const busyRef = useRef(false); // state alone lets a same-frame double tap through

  useEffect(() => {
    let active = true;
    hasUpvoted(howl.id, uid)
      .then((on) => { if (active) setUpvoted(on); })
      .catch((e) => console.warn('Failed to read an upvote:', e));
    return () => { active = false; };
  }, [howl.id, uid]);

  async function run(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      Alert.alert('That didn’t go through', placeErrorMessage(e, 'Please try again.'));
    }
    busyRef.current = false;
    setBusy(false);
  }

  const toggleUpvote = () => run(async () => {
    const result = await upvoteHowl({ voteId: howl.id, on: !upvoted });
    setUpvoted(!upvoted);
    setUpvotes(result.upvotes);
  });

  const openReplies = () => run(async () => setReplies(await listReplies(howl.id, blocked)));

  const sendReply = () => run(async () => {
    const checked = validateHowl(text, REPLY_MAX);
    if (!checked.ok) { Alert.alert('That didn’t go through', checked.message); return; }
    // Shown at once; the saved list replaces it below, and a refusal takes it back out.
    const pending: HowlReply = { id: `pending-${Date.now()}`, uid, dogName: 'You', photoUrl: '', text: checked.value, createdAtMs: Date.now() };
    setReplies((list) => list && [...list, pending]);
    setText('');
    try {
      await replyToHowl({ voteId: howl.id, text: checked.value });
    } catch (e) {
      setReplies((list) => list && list.filter((r) => r.id !== pending.id));
      setText((now) => now || checked.value);
      throw e;
    }
    setReplyCount((n) => n + 1);
    // Not awaited: the box is free again as soon as the reply is saved.
    void listReplies(howl.id, blocked).then(setReplies).catch((e) => console.warn('Failed to reload replies:', e));
  });

  const removeReply = (replyId: string) => Alert.alert('Delete your reply?', undefined, [
    { text: 'Keep it', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: () => void run(async () => {
        await deleteHowlReply({ voteId: howl.id, replyId });
        setReplyCount((n) => Math.max(0, n - 1));
        setReplies((list) => list && list.filter((r) => r.id !== replyId));
      }),
    },
  ]);

  // The count includes blocked members' replies, so with any block it isn't shown.
  const count = blocked.size === 0 ? replyCount : 0;

  const items: ActionItem[] = own ? [
    { key: 'edit', label: 'Edit', icon: 'pencil-outline', onPress: () => onEdit(howl) },
    { key: 'delete', label: 'Delete', icon: 'trash-can-outline', danger: true, onPress: () => confirmDeleteVote(howl.spotId, onChanged) },
  ] : [
    {
      key: 'report', label: `Report or block ${howl.dogName}’s human`, icon: 'flag', danger: true,
      onPress: () => openReportSheet({ reporterId: uid, targetUserId: howl.uid, source: 'howl', voteId: howl.id }, { name: howl.dogName }),
    },
    { key: 'dispute', label: 'Dispute this howl', icon: 'help-circle-outline', onPress: () => setDisputing(true) },
  ];

  const replyItems = (r: HowlReply): ActionItem[] => (r.uid === uid
    ? [{ key: 'delete', label: 'Delete reply', icon: 'trash-can-outline', danger: true, onPress: () => removeReply(r.id) }]
    : [{
      key: 'report', label: 'Report reply', icon: 'flag', danger: true,
      onPress: () => openReportSheet({ reporterId: uid, targetUserId: r.uid, source: 'howlReply', voteId: howl.id, messageId: r.id }, { name: r.dogName }),
    }]);

  return (
    <Paper style={styles.card}>
      <View style={styles.head}>
        <Avatar src={howl.photoUrl} name={howl.dogName} size={40} />
        <View style={styles.grow}>
          <Text style={type.strong}>{howl.dogName}</Text>
          <Text style={type.small}>{ago(howl.createdAtMs)}</Text>
        </View>
        <Tag tone={howl.vote === 'wag' ? 'green' : 'red'} label={howl.vote === 'wag' ? 'Wag' : 'Growl'} icon={howl.vote === 'wag' ? 'paw' : 'alert'} />
      </View>
      {!!howl.howl && <Text style={message}>{howl.howl}</Text>}
      {howl.edits.map((e, i) => (
        <View key={i}>
          <Text style={message}><Text style={type.strong}>{EDIT_PREFIX}</Text> {e.text}</Text>
          <Text style={type.small}>{new Date(e.atMs).toLocaleDateString()}</Text>
        </View>
      ))}
      <View style={styles.actions}>
        <IconAction
          icon="bone" label="Upvote" count={upvotes} pressed={!!upvoted}
          disabled={upvoted === null || busy || ((own || !canTalk) && !upvoted)} onPress={() => void toggleUpvote()}
        />
        <IconAction
          icon="comment-outline" label={count ? 'Replies' : 'Reply'} count={count} expanded={!!replies} disabled={busy}
          onPress={() => (replies ? setReplies(null) : void openReplies())}
        />
        <MoreButton label={`More options for ${howl.dogName}’s howl`} onPress={() => setMenu(true)} />
      </View>
      {replies && (
        <View style={styles.replies}>
          {replies.map((r) => (
            <View key={r.id} style={styles.reply}>
              <View style={styles.head}>
                <Avatar src={r.photoUrl} name={r.dogName} size={28} />
                <View style={styles.grow}>
                  <Text style={type.strong}>{r.dogName}</Text>
                  <Text style={type.small}>{ago(r.createdAtMs)}</Text>
                </View>
                {!r.id.startsWith('pending-') && <MoreButton label={`More options for ${r.dogName}’s reply`} onPress={() => setMenuFor(r)} />}
              </View>
              <Text style={message}>{r.text}</Text>
            </View>
          ))}
          {canTalk ? (
            <>
              <Text style={type.small}>Replies are public, with your dog’s name and photo.</Text>
              <TextInput
                style={formStyles.input} value={text} onChangeText={setText} maxLength={REPLY_MAX} multiline
                placeholder="Write a reply" placeholderTextColor={colors.brownMid} accessibilityLabel={`Reply to ${howl.dogName}`}
              />
              <PaperButton small label="Send reply" busy={busy} disabled={!text.trim()} onPress={() => void sendReply()} />
            </>
          ) : <Text style={type.small}>Finish your dog’s profile to reply.</Text>}
        </View>
      )}
      <ActionSheet visible={menu} title="More options" items={items} onClose={() => setMenu(false)} />
      <ActionSheet visible={!!menuFor} title="More options" items={menuFor ? replyItems(menuFor) : []} onClose={() => setMenuFor(null)} />
      <Sheet visible={disputing} onClose={() => setDisputing(false)}>
        <DisputeForm voteId={howl.id} onClose={() => setDisputing(false)} />
      </Sheet>
    </Paper>
  );
}

const DISPUTE_FIELDS = [
  { key: 'name', label: 'Your name', max: 80 },
  { key: 'role', label: 'Your role at the business', max: 80 },
  { key: 'email', label: 'Contact email', max: 200 },
  { key: 'reason', label: 'Reason', max: 1000 },
] as const;

function DisputeForm({ voteId, onClose }: { voteId: string; onClose: () => void }) {
  const [form, setForm] = useState({ name: '', role: '', email: '', reason: '' });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setSending(true);
    setError(null);
    try {
      await disputeHowl({ voteId, ...form });
      setSent(true);
    } catch (e) {
      setError(placeErrorMessage(e, 'We couldn’t send that. Check your connection and try again.'));
    }
    setSending(false);
  }

  return (
    <>
      <Heading size={24}>Dispute this howl</Heading>
      {sent ? <Slip tone="ok">Sent. The howl stays up while we review it.</Slip> : (
        <>
          <Text style={type.soft}>For the business it’s about. Only our team sees this, and the howl stays up while we review it.</Text>
          {DISPUTE_FIELDS.map((f) => (
            <TextInput
              key={f.key} style={[formStyles.input, f.key === 'reason' && formStyles.multiline]} maxLength={f.max}
              value={form[f.key]} onChangeText={(v) => setForm((old) => ({ ...old, [f.key]: v }))}
              multiline={f.key === 'reason'} placeholder={f.label} placeholderTextColor={colors.brownMid} accessibilityLabel={f.label}
              keyboardType={f.key === 'email' ? 'email-address' : 'default'} autoCapitalize={f.key === 'email' ? 'none' : 'sentences'}
            />
          ))}
          {error && <Slip tone="error">{error}</Slip>}
          <PinkButton label="Send dispute" busy={sending} disabled={Object.values(form).some((v) => !v.trim())} onPress={() => void send()} />
        </>
      )}
      <PaperButton small label="Close" onPress={onClose} />
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  card: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginHorizontal: -8 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  replies: { gap: 10, paddingLeft: 12, borderLeftWidth: 2, borderColor: colors.ink },
  reply: { gap: 4 },
});
