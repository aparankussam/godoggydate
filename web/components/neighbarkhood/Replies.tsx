'use client';
// web/components/neighbarkhood/Replies.tsx
// The public replies under a Neighbarkhood post, and the box to add one. Mirrors
// mobile/components/neighbarkhood/Replies.tsx. Rules live in shared/cityFeed.ts;
// reads and writes in lib/cityFeed.ts.

import { useEffect, useRef, useState } from 'react';
import { emitPostChanged, loadPost, loadReplies, markTargetSeen, removeCityReply, replyCityPost } from '../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { canSeePost, CITY_FEED_LIMITS, isPostLive, isPostShown, QUICK_REPLIES, readUpTo, visibleAnswers } from '../../../shared/cityFeed';
import type { CityPost, CityReply } from '../../../shared/cityFeed';
import { Icon } from '../icons';
import ActionMenu, { type ActionItem } from './ActionMenu';
import { Avatar, MESSAGE, MoreButton } from './CardParts';
import ConfirmDialog from './ConfirmDialog';
import { ago, BUTTON, DogLink } from './PostCard';
import { SafetySheet } from '../ReportProfileMenu';

export interface RepliesProps {
  post: CityPost;
  /** The signed-in member. */
  uid: string;
  /** Pass a state-held set: a new one reloads the replies. */
  blocked: ReadonlySet<string>;
  /** The member's dog profile is complete. */
  canReply: boolean;
  /** After a send, removal or block. With a post: as it reads now. Null: it is
   *  gone for this member. Nothing: unread. Reload it and the blocked set. */
  onChanged: (post?: CityPost | null) => void;
}

const SOFT = 'text-[15px] font-extrabold text-brown-mid';
const SEND = 'btn-secondary min-h-[44px] disabled:cursor-default disabled:opacity-50';

export default function Replies({ post, uid, blocked, canReply, onChanged }: RepliesProps) {
  const [replies, setReplies] = useState<CityReply[] | null>(null); // null until read
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [cards, setCards] = useState<Attendee[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null); // the reply id being confirmed
  const [menuFor, setMenuFor] = useState<{ reply: CityReply; name: string } | null>(null);
  const [reporting, setReporting] = useState<{ reply: CityReply; name: string } | null>(null);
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

  const shown = visibleAnswers(replies ?? [], blocked);
  const replierUids = Array.from(new Set(shown.map((r) => r.uid))).join(',');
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
    const now = fresh && !canSeePost(fresh, uid, Date.now()) ? null : fresh;
    if (now !== undefined) emitPostChanged(post.id, now);
    onChanged(now);
  }

  /** One removal at a time. */
  async function change(save: () => Promise<string | null>, onSaved?: () => void) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setBusy(true);
    setError(null);
    const failure = await save();
    sendingRef.current = false;
    setBusy(false);
    if (failure) setError(failure);
    else onSaved?.();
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
    setError(null);
    sendQueue.current = sendQueue.current.then(async () => {
      const failure = await replyCityPost(post.id, value);
      pendingRef.current = pendingRef.current.filter((r) => r.id !== pending.id);
      if (failure) {
        setReplies((rows) => rows && rows.filter((r) => r.id !== pending.id));
        setText((t) => t || value);
        setError(failure);
      }
      if (!pendingRef.current.length) await refresh(); // after the last send only
    }).catch((e) => console.warn('Reply send failed:', e));
  }

  const open = !post.closedAtMs && !post.claimed && isPostLive(post, Date.now());
  // A past post is read-only, so only report is left on it.
  const canRemove = post.authorUid === uid && isPostShown(post, Date.now());
  const menu: ActionItem[] = !menuFor ? [] : [
    { key: 'report', label: `Report or block ${menuFor.name}’s human`, icon: 'alert', onPress: () => setReporting(menuFor) },
    ...(canRemove ? [{ key: 'remove', label: 'Remove', icon: 'close' as const, danger: true, onPress: () => setRemoving(menuFor.reply.id) }] : []),
  ];

  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-display text-[20px] leading-none text-brown">{shown.length > 0 ? `Replies (${shown.length})` : 'Replies'}</h2>
      {failed && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[14px] font-black text-brown">We couldn’t load the replies.</p>
          <button type="button" className={BUTTON} onClick={() => setVersion((v) => v + 1)}>Try again</button>
        </div>
      )}
      {!replies && !failed && (
        <span className="block text-center text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading replies"><Icon name="paw" size={24} /></span>
      )}
      {replies && shown.length === 0 && <p className={SOFT}>No replies yet. Say something nice.</p>}
      {shown.length > 0 && (
        <ul className="space-y-3">
          {shown.map((r) => {
            const dog = cards.find((c) => c.uid === r.uid);
            const name = dog?.name ?? r.dogName;
            return (
              <li key={r.id} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <DogLink uid={r.uid} name={name} hint={ago(r.createdAtMs)}>
                    <Avatar src={dog?.photo} name={name} size={28} />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[15px] font-black text-brown">{name}</p>
                      <p className="text-[12px] font-semibold text-brown-mid">{ago(r.createdAtMs)}</p>
                    </div>
                  </DogLink>
                  {/* Your own reply has nothing to offer here. */}
                  {r.uid !== uid && <MoreButton label={`More options for ${name}’s reply`} onClick={() => setMenuFor({ reply: r, name })} />}
                </div>
                <p className={MESSAGE}>{r.text}</p>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p role="alert" className="text-[14px] font-black text-red-600">{error}</p>}

      {!open ? (
        <p className={SOFT}>Replies are closed.</p>
      ) : !canReply ? (
        <p className={SOFT}>Finish your dog’s profile to reply.</p>
      ) : (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text); }}>
          {post.template === 'walk_buddy' && (
            <div className="flex flex-wrap gap-2">
              {QUICK_REPLIES.map((q) => <button key={q} type="button" className={SEND} disabled={busy} onClick={() => send(q)}>{q}</button>)}
            </div>
          )}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={CITY_FEED_LIMITS.maxTextLength}
            rows={2}
            placeholder="Write a reply"
            aria-label="Write a reply"
            className="block w-full rounded-xl border-2 border-brown bg-cream px-3 py-2.5 text-[16px] font-bold text-brown placeholder:text-brown-mid"
          />
          <p aria-live="polite" className="text-[13px] font-bold text-brown-mid">{text.length}/{CITY_FEED_LIMITS.maxTextLength}</p>
          <button type="submit" className={SEND} disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send'}</button>
        </form>
      )}

      <ActionMenu open={!!menuFor} title="More options" items={menu} onClose={() => setMenuFor(null)} />
      {reporting && (
        <SafetySheet
          targetUserId={reporting.reply.uid} targetName={`${reporting.name}’s human`} postId={post.id} messageId={reporting.reply.id} source="cityfeed"
          open onClose={() => setReporting(null)}
          onBlocked={() => {
            // Blocking the poster hides the whole post.
            const poster = reporting.reply.uid === post.authorUid;
            if (poster) emitPostChanged(post.id, null);
            onChanged(poster ? null : undefined);
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Remove this reply?"
          confirm="Remove"
          destructive
          onClose={() => setRemoving(null)}
          // Dropped here too, so a failed reload can't leave it listed.
          onConfirm={() => void change(
            () => removeCityReply(post.id, removing),
            () => setReplies((rows) => rows && rows.filter((r) => r.id !== removing)),
          )}
        />
      )}
    </section>
  );
}
