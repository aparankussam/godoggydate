'use client';
// web/components/spots/HowlList.tsx
// "Howls (N)" on a place's page: All/Wags/Growls, most upvoted first, upvote, one level of replies,
// report, dispute, and edit or delete your own.
// Mirrors mobile/components/spots/HowlList.tsx.

import { useEffect, useRef, useState } from 'react';
import ActionMenu, { type ActionItem } from '../neighbarkhood/ActionMenu';
import { Avatar, IconAction, MESSAGE, MoreButton, Tag } from '../neighbarkhood/CardParts';
import ConfirmDialog from '../neighbarkhood/ConfirmDialog';
import { FormError, INPUT, LABEL } from '../neighbarkhood/formParts';
import { ago, BUTTON, DogLink } from '../neighbarkhood/PostCard';
import { SafetySheet } from '../ReportProfileMenu';
import VoteSheet, { Sheet } from './VoteSheet';
import { useWatch } from './hooks';
import {
  deleteHowlReply, deleteSpotVote, disputeHowl, hasUpvoted, replyToHowl, upvoteHowl, watchReplies, watchSpotVotes, type HowlReply,
} from '../../lib/spots';
import { placeErrorMessage } from '../../lib/places';
import { EDIT_PREFIX, REPLY_MAX, sortHowls, spotVoteId, validateHowl, type SpotVote, type Vote } from '../../../shared/spots';

const FILTERS: ReadonlyArray<{ value: Vote | null; label: string }> = [
  { value: null, label: 'All' }, { value: 'wag', label: 'Wags' }, { value: 'growl', label: 'Growls' },
];
const FAILED = 'That didn’t go through. Please try again.';
const label = (vote: Vote) => (vote === 'wag' ? 'Wag' : 'Growl');

/** `name` is the business, looked up by the caller, whose screen has the map. */
export default function HowlList({ uid, spotId, name, blocked }: { uid: string; spotId: string; name: string; blocked: Set<string> }) {
  const { value, failed, retry } = useWatch<SpotVote[]>(spotId, (next, fail) => watchSpotVotes(spotId, next, fail));
  const [filter, setFilter] = useState<Vote | null>(null);
  const howls = sortHowls((value ?? []).filter((v) => !blocked.has(v.uid)));
  if (failed) {
    return (
      <div className="card space-y-2 p-4">
        <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load the howls for {name}.</p>
        <button type="button" className="chip min-h-[44px] px-4" onClick={retry}>Try again</button>
      </div>
    );
  }
  if (!value) return <p role="status" className="card p-4 text-[15px] font-extrabold text-brown-mid">Loading howls…</p>;
  const shown = howls.filter((v) => !filter || v.vote === filter);
  return (
    <section className="space-y-2">
      <h2 className="font-display text-[20px] leading-tight text-brown">Howls ({howls.length})</h2>
      {howls.length === 0 ? <p className="card p-4 text-[15px] font-extrabold text-brown-mid">No howls yet.</p> : (
        <div role="group" aria-label={`Filter howls for ${name}`} className="flex gap-2">
          {FILTERS.map((f) => (
            <button key={f.label} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)} className={`chip min-h-[44px] flex-1 justify-center ${filter === f.value ? 'chip-active' : ''}`}>{f.label}</button>
          ))}
        </div>
      )}
      {howls.length > 0 && shown.length === 0 && <p className="card p-4 text-[15px] font-extrabold text-brown-mid">No {filter}s with a howl yet.</p>}
      <ul className="space-y-2">
        {shown.map((v) => <Howl key={v.uid} uid={uid} vote={v} blocked={blocked} />)}
      </ul>
    </section>
  );
}

function Author({ uid, dogName, photoUrl, hint, size }: { uid: string; dogName: string; photoUrl: string; hint: string; size: 40 | 28 }) {
  return (
    <DogLink uid={uid} name={dogName} hint={hint}>
      <Avatar src={photoUrl} name={dogName} size={size} />
      <span className="min-w-0">
        <span className="block break-words text-[15px] font-black text-brown">{dogName}</span>
        <span className="block text-[12px] font-semibold text-brown-mid">{hint}</span>
      </span>
    </DogLink>
  );
}

function Howl({ uid, vote, blocked }: { uid: string; vote: SpotVote; blocked: Set<string> }) {
  const voteId = spotVoteId(vote.uid, vote.spotId);
  const own = vote.uid === uid;
  const [upvoted, setUpvoted] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<'menu' | 'edit' | 'delete' | 'report' | 'dispute' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    let active = true;
    void hasUpvoted(voteId, uid).then((on) => { if (active) setUpvoted(on); }).catch(() => undefined);
    return () => { active = false; };
  }, [voteId, uid]);

  async function run(action: () => Promise<unknown>) {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(placeErrorMessage(failure, FAILED));
    }
    busy.current = false;
  }

  const close = () => setDialog(null);
  const menu: ActionItem[] = own ? [
    { key: 'edit', label: 'Edit', icon: 'pencil', onPress: () => setDialog('edit') },
    { key: 'delete', label: 'Delete', icon: 'close', danger: true, onPress: () => setDialog('delete') },
  ] : [
    { key: 'report', label: `Report or block ${vote.dogName}’s human`, icon: 'alert', onPress: () => setDialog('report') },
    { key: 'dispute', label: 'Dispute this howl', icon: 'help-circle', onPress: () => setDialog('dispute') },
  ];
  // The count includes replies a member with blocks may not see.
  const replies = blocked.size ? 0 : vote.replyCount;
  return (
    <li className="card space-y-2 p-3">
      <div className="flex items-center gap-2">
        <Author uid={vote.uid} dogName={vote.dogName} photoUrl={vote.photoUrl} hint={ago(vote.createdAtMs)} size={40} />
        <Tag tone={vote.vote === 'wag' ? 'green' : 'red'} label={label(vote.vote)} icon={vote.vote === 'wag' ? 'paw' : 'alert'} />
      </div>
      {!!vote.howl && <p className={MESSAGE}>{vote.howl}</p>}
      {vote.edits.map((e) => (
        <p key={e.atMs} className={MESSAGE}>
          <span className="font-black">{EDIT_PREFIX}</span> {e.text} <span className="text-[12px] font-semibold text-brown-mid">({label(e.vote)}, {ago(e.atMs)})</span>
        </p>
      ))}
      <div className="-mx-2 flex items-center gap-1">
        <IconAction
          icon="bone" label="Upvote" count={vote.upvotes} pressed={upvoted === true}
          // Not your own; one given before that rule can still be taken back.
          disabled={upvoted === null || (own && !upvoted)}
          onClick={() => void run(async () => { await upvoteHowl(voteId, !upvoted); setUpvoted(!upvoted); })}
        />
        <IconAction icon="comment-outline" label={replies ? 'Replies' : 'Reply'} count={replies} expanded={open} onClick={() => setOpen((o) => !o)} />
        <MoreButton label={`More options for ${vote.dogName}’s howl`} onClick={() => setDialog('menu')} />
      </div>
      <FormError>{error}</FormError>
      {open && <Replies uid={uid} voteId={voteId} blocked={blocked} />}
      <ActionMenu open={dialog === 'menu'} title="More options" items={menu} onClose={() => setDialog((d) => (d === 'menu' ? null : d))} />
      {dialog === 'edit' && <VoteSheet uid={uid} spotId={vote.spotId} onClose={close} />}
      {dialog === 'delete' && (
        <ConfirmDialog
          title="Delete your vote?" body="Your howl, its edits and its replies go with it." confirm="Delete" destructive
          onClose={close} onConfirm={() => void run(() => deleteSpotVote(vote.spotId))}
        />
      )}
      {!own && <SafetySheet targetUserId={vote.uid} targetName={`${vote.dogName}’s human`} voteId={voteId} source="howl" open={dialog === 'report'} onClose={close} />}
      {dialog === 'dispute' && <Dispute voteId={voteId} onClose={close} />}
    </li>
  );
}

function Replies({ uid, voteId, blocked }: { uid: string; voteId: string; blocked: Set<string> }) {
  const { value, failed, retry } = useWatch<HowlReply[]>(voteId, (next, fail) => watchReplies(voteId, next, fail));
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState<HowlReply | null>(null);
  const [menuFor, setMenuFor] = useState<HowlReply | null>(null);
  const busyRef = useRef(false);
  const [pending, setPending] = useState<HowlReply[]>([]); // sent, not yet in the live list

  // Once the saved reply arrives, its pending copy goes.
  useEffect(() => {
    if (!value) return;
    setPending((rows) => {
      const left = rows.filter((p) => !value.some((r) => r.uid === p.uid && r.text === p.text));
      return left.length === rows.length ? rows : left;
    });
  }, [value]);

  async function run(action: () => Promise<unknown>, after?: () => void, onFailed?: () => void) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
      after?.();
    } catch (failure) {
      setError(placeErrorMessage(failure, FAILED));
      onFailed?.();
    }
    busyRef.current = false;
    setBusy(false);
  }

  function send() {
    const checked = validateHowl(text, REPLY_MAX);
    if ('message' in checked) { setError(checked.message); return; }
    if (!checked.value) { setError('Write a reply first.'); return; }
    // Shown at once; the live list brings the saved reply and this one drops out.
    const row: HowlReply = { id: `pending-${Date.now()}`, uid, dogName: 'You', photoUrl: '', text: checked.value, createdAtMs: Date.now() };
    setPending((rows) => [...rows, row]);
    setText('');
    void run(
      () => replyToHowl(voteId, checked.value),
      undefined,
      () => { setPending((rows) => rows.filter((r) => r.id !== row.id)); setText((now) => now || checked.value); },
    );
  }

  return (
    <div className="space-y-2 border-l-2 border-brown pl-3">
      {failed && <button type="button" className={BUTTON} onClick={retry}>We couldn’t load the replies. Try again</button>}
      {!value && !failed && <p role="status" className="text-[14px] font-extrabold text-brown-mid">Loading…</p>}
      {value && [...value, ...pending].filter((r) => !blocked.has(r.uid)).map((r) => (
        <div key={r.id} className="space-y-1">
          <div className="flex items-center gap-2">
            <Author uid={r.uid} dogName={r.dogName} photoUrl={r.photoUrl} hint={ago(r.createdAtMs)} size={28} />
            {!r.id.startsWith('pending-') && <MoreButton label={`More options for ${r.dogName}’s reply`} onClick={() => setMenuFor(r)} />}
          </div>
          <p className={MESSAGE}>{r.text}</p>
        </div>
      ))}
      <ActionMenu
        open={!!menuFor} title="More options" onClose={() => setMenuFor(null)}
        items={!menuFor ? [] : menuFor.uid === uid
          ? [{ key: 'delete', label: 'Delete reply', icon: 'close', danger: true, onPress: () => { if (!busy) void run(() => deleteHowlReply(voteId, menuFor.id)); } }]
          : [{ key: 'report', label: 'Report reply', icon: 'alert', onPress: () => setReporting(menuFor) }]}
      />
      <label className={LABEL} htmlFor={`reply-${voteId}`}>Your reply (public to signed-in members)</label>
      <textarea id={`reply-${voteId}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={REPLY_MAX} rows={2} className={INPUT} />
      <FormError>{error}</FormError>
      <button type="button" className={BUTTON} disabled={busy || !text.trim()} onClick={send}>{busy ? 'Sending…' : 'Send reply'}</button>
      {reporting && (
        <SafetySheet
          targetUserId={reporting.uid} targetName={`${reporting.dogName}’s human`} voteId={voteId} messageId={reporting.id} source="howlReply"
          open onClose={() => setReporting(null)}
        />
      )}
    </div>
  );
}

const FIELDS = [
  { key: 'name', label: 'Your name', max: 80, type: 'text', auto: 'name' },
  { key: 'role', label: 'Your role at the business', max: 80, type: 'text', auto: 'organization-title' },
  { key: 'email', label: 'Contact email', max: 200, type: 'email', auto: 'email' },
] as const;

/** For the business: goes to the owner for review. The howl stays up meanwhile. */
function Dispute({ voteId, onClose }: { voteId: string; onClose: () => void }) {
  const [form, setForm] = useState({ name: '', role: '', email: '', reason: '' });
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (state !== 'idle') return;
    setState('sending');
    setError(null);
    try {
      await disputeHowl({ voteId, ...form });
      setState('sent');
    } catch (failure) {
      setError(placeErrorMessage(failure, FAILED));
      setState('idle');
    }
  }

  return (
    <Sheet title="Dispute this howl" onClose={onClose}>
      {state === 'sent' ? (
        <>
          <p role="status" className="text-[15px] font-extrabold">Sent. We’ll review it. The howl stays visible while we do.</p>
          <button type="button" onClick={onClose} className="btn-primary min-h-[44px] w-full">Done</button>
        </>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <p className="text-[14px] font-bold text-brown-mid">For the business this howl is about. It goes to GoDoggyDate for review; the howl stays visible meanwhile.</p>
          {FIELDS.map((f) => (
            <label key={f.key} className={LABEL}>
              {f.label}
              <input required type={f.type} autoComplete={f.auto} maxLength={f.max} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className={`${INPUT} min-h-[44px]`} />
            </label>
          ))}
          <label className={LABEL}>
            Reason
            <textarea required maxLength={1000} rows={4} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className={INPUT} />
          </label>
          <FormError>{error}</FormError>
          <div className="flex gap-2">
            <button type="submit" disabled={state === 'sending'} className="btn-primary min-h-[44px] flex-1 px-5 py-2 disabled:opacity-50">{state === 'sending' ? 'Sending…' : 'Send dispute'}</button>
            <button type="button" onClick={onClose} className="btn-secondary min-h-[44px] px-4 py-2 text-[15px]">Cancel</button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
