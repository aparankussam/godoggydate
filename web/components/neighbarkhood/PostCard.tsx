'use client';
// web/components/neighbarkhood/PostCard.tsx
// One Neighbarkhood post: who wrote it, what it says, its one-tap answers, its
// author's one next step, and everything else behind ⋯; once closed, the outcome
// and Cheer.
// Mirrors mobile/components/neighbarkhood/PostCard.tsx. Answer rules and wording
// live in shared/cityFeed.ts; reads and writes in lib/cityFeed.ts.

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  emitPostChanged, loadChat, loadPost, loadResponses, replyWithSpot, respondCityPost, updateCityPost,
} from '../../lib/cityFeed';
import { listMyPlaceTags, type MyPlaceTag } from '../../lib/places';
import { packDayErrorMessage } from '../../lib/packDay';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { ageLabel } from '../../lib/discover';
import { getBlockedUserIds } from '../../lib/blocks';
import {
  applyResponse, canSeePost, cardActions, closeOutcome, ENDINGS, isPostLive, isPostShown, latestActivity, pickLabel,
  postOutcomeLine, POST_RESPONSES, POST_TEMPLATES, responseLabel, responseLine, seeRepliesLabel, shorten, takesNoAnswers, timeLeft, walkDayTime,
  walkWhen,
} from '../../../shared/cityFeed';
import type { CityChat, CityPost, EndingAction, MenuAction, ResponseKind } from '../../../shared/cityFeed';
import { PLACE_CATEGORIES } from '../../../shared/places';
import { SafetySheet, type SafetySheetProps } from '../ReportProfileMenu';
import ConfirmDialog from './ConfirmDialog';
import ActionMenu from './ActionMenu';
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

const PICK_BUTTON = 'btn-secondary inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2 text-sm';

export function ago(ms: number): string {
  const mins = Math.max(1, Math.round((Date.now() - ms) / 60000));
  if (mins < 60) return `${mins}m ago`;
  return mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
}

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

/** "Report or block <dog>'s human", under a post or a reply. */
export function ReportHuman({ dogName, ...target }: Omit<SafetySheetProps, 'open' | 'onClose' | 'source' | 'targetName'> & { dogName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={BUTTON} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Report or block {dogName}’s human
      </button>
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
  const [spots, setSpots] = useState<MyPlaceTag[] | null>(null); // the "We go to…" choices; null while shut
  const [chosenSpot, setChosenSpot] = useState<MyPlaceTag | null>(null);
  const findingRef = useRef(false);
  const savingRef = useRef(false); // state alone lets a same-frame double tap through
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
  const facts = dog ? [dog.dog.breed, ageLabel(dog.dog.age)].filter(Boolean).join(' · ') : '';
  const mine = answers?.mine ?? null;
  const cardFor = (id: string) => cards.find((c) => c.uid === id);

  const closed = post.closedAtMs > 0;
  // Null when the newest replier is blocked, which hides the count and the preview.
  const activity = latestActivity(post, blocked);
  const cheers = responseLine('cheer', counts.cheer ?? 0, []);
  // A picked Found a Dog still takes "Might be mine", so it isn't shown as claimed.
  const claimed = takesNoAnswers(post);
  // Hidden until read, and never names a blocked member.
  const picked = chat && chat.id === pickedChatId && !blocked.has(chat.pickedUid) ? chat : null;
  const pickHref = `/app/pack/pick/${post.id}`;
  const { next, more } = cardActions({ post, own, past, picked: !!picked });
  const replyLabel = post.replyCount > 0 && activity ? seeRepliesLabel(post.replyCount, blocked.size > 0)
    : closed || past ? 'See replies' : 'Reply';

  function startSave() {
    savingRef.current = true;
    saves.current += 1;
    setSaving(true);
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

  async function answer(kind: ResponseKind) {
    if (!answers || savingRef.current) return;
    startSave();
    const next = answers.mine === kind ? null : kind;
    const nextCounts = applyResponse(counts, answers.mine, next);
    const others = answers.names.filter((n) => n.uid !== uid);
    const everyoneSees = options.find((o) => o.kind === next)?.visibility === 'everyone';
    setCounts(nextCounts);
    setAnswers({ mine: next, names: next && everyoneSees ? [...others, { uid, kind: next, createdAtMs: Date.now() }] : others });
    const failure = await respondCityPost(post.id, next);
    if (failure) {
      setCounts(counts);
      setAnswers(null); // unknown until read again
      setError(failure);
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

  async function openSpots() {
    if (savingRef.current || findingRef.current) return;
    findingRef.current = true;
    setError(null);
    try {
      const tags = await listMyPlaceTags(uid);
      // A request without a category takes any of your spots.
      setSpots(post.category ? tags.filter((t) => t.category === post.category) : tags);
    } catch (failure) {
      console.warn('Failed to load spots:', failure);
      setError('We couldn’t load your spots. Please try again.');
    }
    findingRef.current = false;
  }

  async function sendSpot(placeId: string) {
    if (savingRef.current) return;
    startSave();
    const failure = await replyWithSpot(post.id, placeId);
    if (failure) setError(failure);
    await resync(); // shows the new reply, or what changed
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

  const when = !past && post.template === 'walk_buddy' ? walkWhen(post, Date.now()) : '';
  // A walk posted without a note has its day and time as text; the line above says
  // it, and a past post hides it.
  const note = (when || past) && post.text === walkDayTime(post.localDate ?? '', post.localTime ?? '') ? '' : post.text;
  const text = (
    <>
      {!!when && <p className="break-words text-[16px] font-black text-brown">{post.place ? `${when} · ${post.place}` : when}</p>}
      {!!note && <p className="break-words text-[16px] font-bold text-brown">{note}</p>}
      {!!post.photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={post.photoUrl} alt={`Photo: ${shorten(post.text, 40)}`} loading="lazy"
          className="aspect-[4/3] w-full rounded-xl border-2 border-brown object-cover"
        />
      )}
    </>
  );

  const age = closed ? `Closed ${ago(post.closedAtMs)}`
    : past ? `Ended ${ago(post.expiresAtMs)}`
      : `${ago(post.createdAtMs)} · ${claimed ? 'claimed' : timeLeft(post.expiresAtMs, Date.now())}`;
  const brief = [when && post.place ? `${when} · ${post.place}` : when, note].filter(Boolean).join(' — ');
  const meta = `${template.label} · ${closed || past ? age : claimed ? 'claimed' : timeLeft(post.expiresAtMs, Date.now())}`;
  // Your own post leads with what you wrote; a neighbor's with their dog's name.
  const compactHead = (
    <Link href={`/app/pack/post/${post.id}`} className="block min-h-[44px] space-y-1">
      {own ? (
        <>
          <span className="line-clamp-2 break-words text-[16px] font-black text-brown">{brief || template.label}</span>
          <span className="block text-[13px] font-bold text-brown-mid">{meta}</span>
        </>
      ) : (
        <>
          <span className="flex items-center gap-2">
            {dog?.photo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={dog.photo} alt="" className="h-7 w-7 flex-none rounded-full border-2 border-brown object-cover" />
              : <Icon name="paw" size={20} className="text-brown" />}
            <span className="min-w-0 truncate text-[16px] font-black text-brown">{dogName}</span>
            <span className="flex-none text-[13px] font-bold text-brown-mid">· {meta}</span>
          </span>
          {!!brief && <span className="line-clamp-2 break-words text-[16px] font-bold text-brown">{brief}</span>}
          {!past && !!post.place && !when && <span className="block truncate text-[13px] font-bold text-brown-mid">{post.place}</span>}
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
            <div className="flex items-center gap-2.5">
              <DogLink uid={post.authorUid} name={dogName} hint={facts || undefined}>
                <DogPhoto dog={dog} />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[16px] font-black text-brown">{dogName}</p>
                  {facts && <p className="break-words text-[14px] font-bold text-brown-mid">{facts}</p>}
                </div>
              </DogLink>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border-2 border-brown px-2.5 py-0.5 text-[13px] font-black text-brown">{template.label}</span>
              {post.category && PLACE_CATEGORIES[post.category] && (
                <span className="rounded-full border-2 border-brown px-2.5 py-0.5 text-[13px] font-black text-brown">{PLACE_CATEGORIES[post.category].label}</span>
              )}
              <span className="text-[13px] font-bold text-brown-mid">{age}</span>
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
          {!closed && options.map((o) => {
            // Names only for 'in', the one answer everyone may see.
            const inNames = o.kind === 'in' ? names.filter((n) => n.kind === 'in').flatMap((n) => cardFor(n.uid)?.name ?? []) : [];
            const line = responseLine(o.kind, counts[o.kind] ?? 0, inNames, post.swap);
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
        <div className="flex flex-wrap gap-2">
          {/* Where new answers are refused, yours can still be removed. */}
          {!own && !closed && !past && options.filter((o) => !takesNoAnswers(post) || mine === o.kind).map((o) => (
            <button
              key={o.kind}
              type="button"
              aria-pressed={mine === o.kind}
              disabled={!answers || saving}
              onClick={() => void answer(o.kind)}
              className={`${BUTTON} ${mine === o.kind ? 'chip-active' : ''}`}
            >
              {mine === o.kind && <Icon name="check" />}
              {responseLabel(post, o.kind)}
            </button>
          ))}
          {!own && !closed && post.template === 'recommend' && !post.claimed && isPostLive(post, Date.now()) && (
            // aria-disabled, not disabled: the dialog hands focus back here while the reply saves.
            <button type="button" className={`${BUTTON} aria-disabled:opacity-50`} aria-disabled={saving} aria-haspopup="dialog" onClick={() => void openSpots()}>
              <Icon name="map-marker-outline" />
              We go to…
            </button>
          )}
          {!own && closed && (
            <button
              type="button"
              aria-pressed={mine === 'cheer'}
              disabled={!answers || saving}
              onClick={() => void answer('cheer')}
              className={`${BUTTON} ${mine === 'cheer' ? 'chip-active' : ''}`}
            >
              {mine === 'cheer' && <Icon name="check" />}
              Cheer
            </button>
          )}
          {next === 'chat' && picked && (
            <Link href={`/app/pack/chats/${picked.id}`} className={PICK_BUTTON}>
              <Icon name="chat-outline" />
              Open chat
            </Link>
          )}
          {next === 'pick' && (
            <Link href={pickHref} className={PICK_BUTTON}>
              <Icon name="hand-pointing-right" />
              {pickLabel(post.template)}
            </Link>
          )}
          {next && next !== 'chat' && next !== 'pick' && (
            <button type="button" className={BUTTON} disabled={saving} onClick={() => setConfirming(next)}>{ENDINGS[next].label}</button>
          )}
          {/* Together, so ⋯ never wraps onto a line of its own. */}
          <div className="ml-auto flex gap-2">
            {!showWho && ((!closed && !past) || post.replyCount > 0) && (
              <Link href={`/app/pack/post/${post.id}`} className={BUTTON}>
                <Icon name="comment-outline" />
                {replyLabel}
              </Link>
            )}
            <button type="button" className={`${BUTTON} min-w-[44px] justify-center`} aria-haspopup="dialog" aria-label={`More options for ${dogName}’s ${template.label}`} onClick={() => setMenu(true)}>
              <Icon name="dots-horizontal" />
            </button>
          </div>
        </div>
      </article>
      <ActionMenu open={menu} title="More options" items={more.map(menuItem)} onClose={() => setMenu(false)} />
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
      {spots && !closed && (
        <ConfirmDialog
          title="We go to…"
          body={spots.length ? undefined : `You haven’t added a ${(post.category && PLACE_CATEGORIES[post.category]?.noun) || 'place'} yet.`}
          onClose={() => setSpots(null)}
        >
          <div className="flex flex-col gap-2">
            {spots.map((tag) => (
              <button
                key={tag.placeId} type="button" className={BUTTON} aria-label={`We go to ${tag.name}`}
                onClick={() => { setSpots(null); setChosenSpot(tag); }}
              >
                {tag.name}
              </button>
            ))}
            {spots.length === 0 && (
              <Link href="/app/pack/city/recommend" className={`${BUTTON} justify-center`} onClick={() => setSpots(null)}>
                <Icon name="plus" />
                Add a spot
              </Link>
            )}
          </div>
        </ConfirmDialog>
      )}
      {chosenSpot && (
        <ConfirmDialog
          key="reply"
          title={`Reply “We go to ${chosenSpot.name}”?`}
          body="Neighbors will see that you go here."
          confirm="Post reply"
          onClose={() => setChosenSpot(null)}
          onConfirm={() => void sendSpot(chosenSpot.placeId)}
        />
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
