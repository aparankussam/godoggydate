'use client';
// web/components/neighbarkhood/PostCard.tsx
// One Neighbarkhood post: a dog header with its colored type tag, what it says,
// the main button (your answer, or the author's next step) and an icon row:
// reaction, replies and ⋯. Once closed, the outcome and Cheer.
// Mirrors mobile/components/neighbarkhood/PostCard.tsx. Answer rules and wording
// live in shared/cityFeed.ts; reads and writes in lib/cityFeed.ts.

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  emitPostChanged, loadChat, loadPost, loadResponses, respondCityPost, updateCityPost,
} from '../../lib/cityFeed';
import { packDayErrorMessage } from '../../lib/packDay';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { getBlockedUserIds } from '../../lib/blocks';
import {
  applyResponse, canSeePost, cardActions, cardAnswers, closeOutcome, ENDINGS, isPostLive, isPostShown, pickLabel,
  postOutcomeLine, POST_RESPONSES, POST_TEMPLATES, replyButtonLabel, responseLabel, responseLine, shorten, takesNoAnswers, walkDayTime,
  walkWhen, briefLine,
} from '../../../shared/cityFeed';
import type { CityChat, CityPost, EndingAction, MenuAction, ResponseKind } from '../../../shared/cityFeed';
import { SafetySheet, type SafetySheetProps } from '../ReportProfileMenu';
import ConfirmDialog from './ConfirmDialog';
import ActionMenu, { type ActionItem } from './ActionMenu';
import { ReplyPreview, WhosIn } from './FeedFaces';
import { ago, Avatar, IconAction, MESSAGE, MoreButton, Tag } from './CardParts';
import { answerButtonText, REACTION_ICONS, rowCount, rowKind, splitAnswers, tagTime, TYPE_TONE } from '../../../shared/postCards';
import { Icon, type IconName } from '../icons';

export interface PostCardProps {
  post: CityPost;
  /** The signed-in member. */
  uid: string;
  /** The author's dog from loadDogCards; without it the stored name shows. */
  dog?: Attendee;
  /** Pass a state-held set: a new one reloads the answers. */
  blocked: ReadonlySet<string>;
  /** With a post: it changed, so replace it, and drop any load already in flight.
   *  Without: it was deleted, found gone or its author blocked, so reload
   *  (including the blocked set). */
  onChanged: (updated?: CityPost) => void;
  /** The post page: adds the "Who's in" list and drops the Reply / See replies link. */
  showWho?: boolean;
  /** Home and My Barks: a one-line header that opens the post, two lines of text, no photo. */
  compact?: boolean;
}

const ENDING_ICONS: Record<EndingAction, IconName> = {
  answered: 'check', all_clear: 'check', sorted: 'check', reunited: 'check', gifted: 'gift', close: 'lock', cancel: 'close', delete: 'close',
};

type Answers = Awaited<ReturnType<typeof loadResponses>>;

export const BUTTON = 'chip min-h-[44px] px-4 disabled:cursor-default disabled:opacity-50';

// The card's button bar: one height, and labels that wrap on narrow screens.
const BAR = 'flex min-h-[48px] min-w-0 flex-wrap items-center justify-center gap-1 rounded-3xl border-2 border-brown px-2 pb-2 pt-1 text-center text-sm font-extrabold text-brown transition-all hover:brightness-95 disabled:cursor-default disabled:opacity-50';
const BAR_PINK = `${BAR} flex-1 basis-0 bg-[#FF5C8D] shadow-[inset_0_-5px_0_#D63A6B]`;
const BAR_AMBER = `${BAR} flex-1 basis-0 bg-[#FFC56B] shadow-[inset_0_-5px_0_#E8820C]`;

export { ago }; // lives with the card pieces, so FeedFaces needn't import this file

export function DogPhoto({ dog }: { dog?: Attendee }) {
  return dog?.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={dog.photo} alt={`Photo of ${dog.name}`} className="h-12 w-12 flex-none rounded-full border-2 border-brown object-cover" />
  ) : (
    <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream-dark text-brown">
      <Icon name="paw" size={24} />
    </span>
  );
}

/** A dog's photo and name, linking to its card. */
export function DogLink({ uid, name, hint, children }: { uid: string; name: string; hint?: string; children: React.ReactNode }) {
  const hintId = useId();
  return (
    <>
      <Link
        href={`/app/pack/dog/${uid}`}
        aria-label={`${name}’s dog card`}
        aria-describedby={hint ? hintId : undefined}
        className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5"
      >
        {children}
      </Link>
      {/* The label replaces the link's text, so the rest is read from here. */}
      {hint && <span id={hintId} hidden>{hint}</span>}
    </>
  );
}

/** "⋯" beside a neighbor in "Who's in": report or block their human. */
export function ReportHuman({ dogName, ...target }: Omit<SafetySheetProps, 'open' | 'onClose' | 'source' | 'targetName'> & { dogName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <MoreButton label={`Report or block ${dogName}’s human`} onClick={() => setOpen(true)} />
      <SafetySheet {...target} targetName={`${dogName}’s human`} source="cityfeed" open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export default function PostCard({ post, uid, dog, blocked, onChanged, showWho, compact }: PostCardProps) {
  const router = useRouter();
  const options = POST_RESPONSES[post.template] ?? [];
  const [counts, setCounts] = useState(post.responseCounts ?? {});
  const [answers, setAnswers] = useState<Answers | null>(null); // null until read
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [cards, setCards] = useState<Attendee[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false); // ⋯ is open
  const [reporting, setReporting] = useState(false);
  const [confirming, setConfirming] = useState<EndingAction | null>(null);
  const [gone, setGone] = useState(false); // deleted or blocked: hidden even if the reload fails
  const [chat, setChat] = useState<CityChat | null>(null); // the poster's current pick
  const savingRef = useRef(false); // state alone lets a same-frame double tap through
  // Set while an answer saves: a tap meanwhile shows at once and is sent after it (undefined: none).
  const answering = useRef<{ next?: ResponseKind | null } | null>(null);
  const saves = useRef(0); // bumped as a save starts and ends: reads begun before either are stale
  const latestPost = useRef(post); // a reload during a save may replace the prop

  useEffect(() => {
    latestPost.current = post;
    if (!savingRef.current) setCounts(post.responseCounts ?? {});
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
  const pickHref = `/app/pack/pick/${post.id}`;
  const { next, more } = cardActions({ post, own, past, picked: !!picked });
  const offered = cardAnswers({ post, own, past, mine });
  const { primary, menu: menuKinds } = splitAnswers(offered);
  const reaction = rowKind(post, own, primary);
  const countOf = (kind: ResponseKind) => rowCount(post.template, kind, own, counts);
  const replyCount = blocked.size ? 0 : post.replyCount; // the count includes replies a member with blocks may not see

  /** `hold`: grey out the buttons until it ends. An answer doesn't: it shows at once. */
  function startSave(hold = true) {
    savingRef.current = true;
    saves.current += 1;
    if (hold) setSaving(true);
    setError(null);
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
    setAnswers({ mine: next, names: next && everyoneSees ? [...others, { uid, kind: next, createdAtMs: Date.now() }] : others });
    if (answering.current) {
      answering.current.next = next;
      return;
    }
    const queued: { next?: ResponseKind | null } = {};
    answering.current = queued;
    startSave(false);
    const before = { counts, mine: answers.mine };
    let sent = next;
    let failure = await respondCityPost(post.id, sent);
    while (!failure && queued.next !== undefined) {
      const want = queued.next;
      queued.next = undefined;
      if (want !== sent) {
        sent = want;
        failure = await respondCityPost(post.id, sent);
      }
    }
    answering.current = null;
    if (failure) {
      setCounts(before.counts);
      setAnswers(null); // unknown until read again
      setError(failure);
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
    } catch (failure) {
      setError(packDayErrorMessage(failure, 'That didn’t go through. Please try again.'));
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

  function menuItem(action: MenuAction) {
    if (action === 'report') {
      return { key: action, label: `Report or block ${dogName}’s human`, icon: 'alert' as const, onPress: () => setReporting(true) };
    }
    if (action === 'repick') {
      return { key: action, label: 'Pick someone else', icon: 'hand-pointing-right' as const, onPress: () => router.push(pickHref) };
    }
    return {
      key: action, label: ENDINGS[action].label, icon: ENDING_ICONS[action], danger: action === 'delete',
      onPress: () => { if (!savingRef.current) setConfirming(action); },
    };
  }

  const answerItem = (kind: ResponseKind): ActionItem => ({
    key: kind,
    label: `${responseLabel(post, kind) || 'Remove my answer'}${mine === kind ? ', chosen' : ''}`,
    icon: mine === kind ? 'check' : REACTION_ICONS[kind],
    onPress: () => void answer(kind),
  });
  const pink = primary ? (
    <button
      type="button" aria-pressed={mine === primary} disabled={!answers || saving}
      onClick={() => void answer(primary)} className={primary === 'seen' ? BAR_AMBER : BAR_PINK}
    >
      {mine === primary && <Icon name="check" />}
      {answerButtonText(post, primary, countOf(primary) ?? 0)}
    </button>
  ) : next === 'chat' && picked ? (
    <Link href={`/app/pack/chats/${picked.id}`} className={BAR_PINK}>
      <Icon name="chat-outline" />
      Open chat
    </Link>
  ) : next === 'pick' ? (
    <Link href={pickHref} className={BAR_PINK}>
      {pickLabel(post.template)}
    </Link>
  ) : next && next !== 'chat' ? (
    <button type="button" className={BAR_PINK} disabled={saving} onClick={() => setConfirming(next)}>{ENDINGS[next].label}</button>
  ) : null;

  const when = !past && post.template === 'walk_buddy' ? walkWhen(post, Date.now()) : '';
  // A walk posted without a note has its day and time as text; the line above says
  // it, and a past post hides it.
  const note = (when || past) && post.text === walkDayTime(post.localDate ?? '', post.localTime ?? '') ? '' : post.text;
  const text = (
    <>
      {!!when && <p className="break-words text-[15px] font-black text-brown">{post.place ? `${when} · ${post.place}` : when}</p>}
      {!!note && <p className={MESSAGE}>{note}</p>}
      {!!post.photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={post.photoUrl} alt={`Photo: ${shorten(post.text, 40)}`} loading="lazy"
          className="aspect-[4/3] w-full rounded-xl border-2 border-brown object-cover"
        />
      )}
    </>
  );

  const stamp = closed ? `Closed ${ago(post.closedAtMs)}`
    : past ? `Ended ${ago(post.expiresAtMs)}`
      : `${ago(post.createdAtMs)}${claimed ? ' · claimed' : ''}`;
  const meta = [dog?.dog.breed, stamp].filter(Boolean).join(' · ');
  const left = closed || past ? null : tagTime(post.expiresAtMs, Date.now());
  const tag = <Tag tone={TYPE_TONE[post.template]} label={left ? `${template.label} · ${left}` : template.label} />;
  const name = (text: string) => <span className="block break-words text-[15px] font-black text-brown">{text}</span>;
  const metaLine = <span className="block break-words text-[12px] font-semibold text-brown-mid">{meta}</span>;
  const brief = briefLine(when, post.place, note);
  // Your own post leads with what you wrote; a neighbor's with their dog's name.
  const compactHead = (
    <Link href={`/app/pack/post/${post.id}`} className="block min-h-[44px] space-y-1.5">
      {own ? (
        <>
          <span className={`line-clamp-2 ${MESSAGE}`}>{brief || template.label}</span>
          <span className="flex flex-wrap items-center gap-2">{tag}<span className="text-[12px] font-semibold text-brown-mid">{stamp}</span></span>
        </>
      ) : (
        <>
          <span className="flex flex-wrap items-center gap-2">
            <Avatar src={dog?.photo} name={dogName} size={28} />
            <span className="min-w-[8rem] flex-1">{name(dogName)}{metaLine}</span>
            {tag}
          </span>
          {!!brief && <span className={`line-clamp-2 ${MESSAGE}`}>{brief}</span>}
          {!past && !!post.place && !when && <span className="block truncate text-[12px] font-semibold text-brown-mid">{post.place}</span>}
        </>
      )}
    </Link>
  );

  return (
    <div className="space-y-3">
      <article className="card space-y-2.5 p-4">
        {closed && (
          <>
            <p className="rounded-xl bg-cream-dark px-3 py-2 text-[16px] font-black text-brown">{postOutcomeLine(post, blocked)}</p>
            {/* Mounted while empty so the first cheer is announced; sr-only leaves no gap. */}
            <p aria-live="polite" className={cheers ? 'text-[16px] font-black text-brown' : 'sr-only'}>{cheers}</p>
            {!compact && text}
          </>
        )}
        {compact ? compactHead : (
          <>
            {/* The tag drops under the name when there is no room beside it. */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[10rem] flex-1">
                <DogLink uid={post.authorUid} name={dogName} hint={meta}>
                  <Avatar src={dog?.photo} name={dogName} size={40} />
                  <span className="min-w-0 flex-1">{name(dogName)}{metaLine}</span>
                </DogLink>
              </div>
              {tag}
            </div>
            {!closed && text}
            {!past && post.place && !when && (
              <p className="flex items-center gap-1.5 break-words text-[14px] font-bold text-brown-mid">
                <Icon name="map-marker" /> <span className="min-w-0">{post.place}</span>
              </p>
            )}
          </>
        )}
        <div aria-live="polite">
          {!closed && options.filter((o) => own || o.kind === 'in' || o.kind === 'all_clear').map((o) => {
            if (o.kind === 'in') {
              // Faces and names only here: 'in' is the one answer everyone may see.
              const going = names.filter((n) => n.kind === 'in').flatMap((n) => cardFor(n.uid) ?? []);
              return <WhosIn key={o.kind} count={counts.in ?? 0} dogs={going} />;
            }
            const line = responseLine(o.kind, counts[o.kind] ?? 0, [], post.swap);
            return line ? <p key={o.kind} className="text-[15px] font-black text-brown">{line}</p> : null;
          })}
        </div>
        {loadFailed && !answers && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-[14px] font-black text-brown">We couldn’t load the answers.</p>
            <button type="button" className={BUTTON} onClick={() => setRetry((n) => n + 1)}>Try again</button>
          </div>
        )}
        {picked && <p className="break-words text-[15px] font-black text-brown">You picked {picked.pickedDogName}</p>}
        {error && <p role="alert" className="text-[14px] font-black text-red-600">{error}</p>}
        {pink && <div className="flex">{pink}</div>}
        <div className={`-mx-2 flex items-center gap-1 ${!showWho && post.replyCount > 0 ? '' : '-mb-2'}`}>
          {reaction && (
            <IconAction
              icon={REACTION_ICONS[reaction]} label={responseLabel(post, reaction) || 'Remove my answer'} count={countOf(reaction)}
              pressed={reaction === primary ? mine === reaction : undefined}
              disabled={reaction !== primary || !answers || saving} onClick={() => void answer(reaction)}
              duplicate={!!pink && reaction === primary}
            />
          )}
          {!showWho && ((!closed && !past) || post.replyCount > 0) && (
            <IconAction
              icon="comment-outline" label={replyCount ? 'Replies' : replyButtonLabel(0, false, closed || past)} count={replyCount}
              href={`/app/pack/post/${post.id}`}
            />
          )}
          <MoreButton label={`More options for ${dogName}’s ${template.label}`} onClick={() => setMenu(true)} />
        </div>
        {!showWho && post.replyCount > 0 && <ReplyPreview post={post} blocked={blocked} />}
      </article>
      <ActionMenu open={menu} title="More options" items={[...(answers ? menuKinds.map(answerItem) : []), ...more.map(menuItem)]} onClose={() => setMenu(false)} />
      {!own && (
        <SafetySheet
          targetUserId={post.authorUid} targetName={`${dogName}’s human`} postId={post.id} source="cityfeed"
          open={reporting} onClose={() => setReporting(false)} onBlocked={drop}
        />
      )}

      {showWho && names.length > 0 && (
        <section className="card space-y-2.5 p-4">
          <h2 className="font-display text-[20px] leading-none text-brown">Who’s in</h2>
          <ul className="space-y-2.5">
            {names.map((n) => {
              const row = cardFor(n.uid);
              const name = row?.name ?? 'A neighbor’s dog';
              const said = responseLabel(post, n.kind) || undefined;
              return (
                <li key={n.uid} className="flex flex-wrap items-center gap-2">
                  <DogLink uid={n.uid} name={name} hint={said}>
                    <DogPhoto dog={row} />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[16px] font-black text-brown">{name}</p>
                      <p className="text-[14px] font-bold text-brown-mid">{said}</p>
                    </div>
                  </DogLink>
                  {n.uid !== uid && (
                    <ReportHuman targetUserId={n.uid} dogName={row?.name ?? 'this dog'} postId={post.id} onBlocked={() => onChanged()} />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {confirming && (
        <ConfirmDialog
          title={ENDINGS[confirming].title}
          body={ENDINGS[confirming].body}
          confirm={ENDINGS[confirming].confirm}
          destructive={confirming === 'delete'}
          onClose={() => setConfirming(null)}
          onConfirm={() => void end(confirming)}
        />
      )}
    </div>
  );
}
