'use client';
// web/components/neighbarkhood/PostCard.tsx
// One Neighbarkhood post: who wrote it, what it says, and its one-tap answers.
// Mirrors mobile/components/neighbarkhood/PostCard.tsx. Answer rules and wording
// live in shared/cityFeed.ts; reads and writes in lib/cityFeed.ts.

import { useEffect, useRef, useState } from 'react';
import { loadPost, loadResponses, respondCityPost, updateCityPost } from '../../lib/cityFeed';
import { loadDogCards, type Attendee } from '../../lib/packDayAttendees';
import { ageLabel } from '../../lib/discover';
import { getBlockedUserIds } from '../../lib/blocks';
import { applyResponse, isPostLive, POST_RESPONSES, POST_TEMPLATES, responseLine, timeLeft } from '../../../shared/cityFeed';
import type { CityPost, ResponseKind } from '../../../shared/cityFeed';
import { PLACE_CATEGORIES } from '../../../shared/places';
import ReportProfileMenu from '../ReportProfileMenu';
import { Icon } from '../icons';

export interface PostCardProps {
  post: CityPost;
  /** The signed-in member. */
  uid: string;
  /** The author's dog from loadDogCards; without it the stored name shows. */
  dog?: Attendee;
  /** Pass a state-held set: a new one reloads the answers. */
  blocked: ReadonlySet<string>;
  /** With a post: it changed, so replace it, and drop any load already in flight.
   *  Without: it was claimed, deleted, found gone or its author blocked, so
   *  reload (including the blocked set). */
  onChanged: (updated?: CityPost) => void;
  /** Adds the "Who's in" list under the card (the post page). */
  showWho?: boolean;
}

type Answers = Awaited<ReturnType<typeof loadResponses>>;

const BUTTON = 'chip min-h-[44px] px-4 disabled:cursor-default disabled:opacity-50';

function ago(ms: number): string {
  const mins = Math.max(1, Math.round((Date.now() - ms) / 60000));
  if (mins < 60) return `${mins}m ago`;
  return mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
}

function DogPhoto({ dog }: { dog?: Attendee }) {
  return dog?.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={dog.photo} alt={`Photo of ${dog.name}`} className="h-12 w-12 flex-none rounded-full border-2 border-brown object-cover" />
  ) : (
    <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream-dark text-brown">
      <Icon name="paw" size={24} />
    </span>
  );
}

export default function PostCard({ post, uid, dog, blocked, onChanged, showWho }: PostCardProps) {
  const options = POST_RESPONSES[post.template] ?? [];
  const [counts, setCounts] = useState(post.responseCounts ?? {});
  const [answers, setAnswers] = useState<Answers | null>(null); // null until read
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [cards, setCards] = useState<Attendee[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false); // claimed, deleted or blocked: gone even if the reload fails
  const savingRef = useRef(false); // state alone lets a same-frame double tap through
  const saves = useRef(0); // bumped as a save starts and ends: reads begun before either are stale

  useEffect(() => {
    if (!savingRef.current) setCounts(post.responseCounts ?? {});
  }, [post]);

  useEffect(() => {
    if (!POST_RESPONSES[post.template]?.length) return undefined;
    let active = true;
    const at = saves.current;
    setLoadFailed(false);
    loadResponses(post, uid, blocked)
      .then((r) => { if (active && at === saves.current && !savingRef.current) setAnswers(r); })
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
  if (closed || !template || blocked.has(post.authorUid)) return null;

  const own = post.authorUid === uid;
  const dogName = dog?.name ?? post.authorDogName;
  const facts = dog ? [dog.dog.breed, ageLabel(dog.dog.age)].filter(Boolean).join(' · ') : '';
  const mine = answers?.mine ?? null;
  const cardFor = (id: string) => cards.find((c) => c.uid === id);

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

  async function answer(kind: ResponseKind) {
    if (!answers || savingRef.current) return;
    startSave();
    const next = answers.mine === kind ? null : kind;
    const nextCounts = applyResponse(counts, answers.mine, next);
    const others = answers.names.filter((n) => n.uid !== uid);
    const everyoneSees = options.find((o) => o.kind === next)?.visibility === 'everyone';
    setCounts(nextCounts);
    setAnswers({ mine: next, names: next && everyoneSees ? [...others, { uid, kind: next }] : others });
    const failure = await respondCityPost(post.id, next);
    if (!failure) {
      endSave();
      onChanged({ ...post, responseCounts: nextCounts });
      return;
    }
    // Roll back, then re-read: the post may have changed, or the save may have landed.
    setCounts(counts);
    setAnswers(answers);
    setError(failure);
    // The refusal may be a new block, which the list's blocked set predates.
    const [fresh, hidden] = await Promise.all([loadPost(post.id).catch(() => undefined), getBlockedUserIds(uid)]);
    setAnswers(null); // unknown until read again
    endSave();
    setRetry((n) => n + 1);
    if (hidden.has(post.authorUid)) { setClosed(true); onChanged(); }
    else if (fresh === null || (fresh && !isPostLive(fresh, Date.now()))) onChanged();
    else if (fresh) onChanged(fresh);
  }

  async function close(action: 'claim' | 'delete') {
    if (savingRef.current) return;
    startSave();
    try {
      await updateCityPost(post.id, action);
      setClosed(true);
      onChanged();
    } catch {
      setError('That didn’t go through. Please try again.');
      setRetry((n) => n + 1); // an answers read in flight during the save was dropped
    } finally {
      endSave();
    }
  }

  return (
    <div className="space-y-3">
      <article className="card space-y-2.5 p-4">
        <div className="flex items-center gap-2.5">
          <DogPhoto dog={dog} />
          <div className="min-w-0 flex-1">
            <p className="break-words text-[16px] font-black text-brown">{dogName}</p>
            {facts && <p className="break-words text-[14px] font-bold text-brown-mid">{facts}</p>}
          </div>
          {!own && (
            <ReportProfileMenu
              variant="dots"
              targetUserId={post.authorUid}
              targetName={`${dogName}’s human`}
              postId={post.id}
              onBlocked={() => { setClosed(true); onChanged(); }}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border-2 border-brown px-2.5 py-0.5 text-[13px] font-black text-brown">{template.label}</span>
          {post.category && PLACE_CATEGORIES[post.category] && (
            <span className="rounded-full border-2 border-brown px-2.5 py-0.5 text-[13px] font-black text-brown">{PLACE_CATEGORIES[post.category].label}</span>
          )}
          <span className="text-[13px] font-bold text-brown-mid">{ago(post.createdAtMs)} · {post.claimed ? 'claimed' : timeLeft(post.expiresAtMs, Date.now())}</span>
        </div>
        <p className="break-words text-[16px] font-bold text-brown">{post.text}</p>
        {post.place && (
          <p className="flex items-center gap-1.5 break-words text-[14px] font-bold text-brown-mid">
            <Icon name="map-marker" /> <span className="min-w-0">{post.place}</span>
          </p>
        )}
        <div aria-live="polite">
          {options.map((o) => {
            // Names only for 'in', the one answer everyone may see.
            const inNames = o.kind === 'in' ? names.filter((n) => n.kind === 'in').flatMap((n) => cardFor(n.uid)?.name ?? []) : [];
            const line = responseLine(o.kind, counts[o.kind] ?? 0, inNames);
            return line ? <p key={o.kind} className="text-[15px] font-black text-brown">{line}</p> : null;
          })}
        </div>
        {loadFailed && !answers && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-[14px] font-black text-brown">We couldn’t load the answers.</p>
            <button type="button" className={BUTTON} onClick={() => setRetry((n) => n + 1)}>Try again</button>
          </div>
        )}
        {error && <p role="alert" className="text-[14px] font-black text-red-600">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {/* A claimed post takes no new answers, but yours can still be removed. */}
          {!own && options.filter((o) => !post.claimed || mine === o.kind).map((o) => (
            <button
              key={o.kind}
              type="button"
              aria-pressed={mine === o.kind}
              disabled={!answers || saving}
              onClick={() => void answer(o.kind)}
              className={`${BUTTON} ${mine === o.kind ? 'chip-active' : ''}`}
            >
              {mine === o.kind && <Icon name="check" />}
              {o.label}
            </button>
          ))}
          {own && post.template === 'free_lend' && !post.claimed && (
            <button type="button" className={BUTTON} disabled={saving} onClick={() => void close('claim')}>Mark claimed</button>
          )}
          {own && (
            <button type="button" className={BUTTON} disabled={saving} onClick={() => void close('delete')}>Delete</button>
          )}
        </div>
      </article>

      {showWho && names.length > 0 && (
        <section className="card space-y-2.5 p-4">
          <h2 className="font-display text-[20px] leading-none text-brown">Who’s in</h2>
          <ul className="space-y-2.5">
            {names.map((n) => {
              const row = cardFor(n.uid);
              return (
                <li key={n.uid} className="flex items-center gap-2.5">
                  <DogPhoto dog={row} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[16px] font-black text-brown">{row?.name ?? 'A neighbor’s dog'}</p>
                    <p className="text-[14px] font-bold text-brown-mid">{options.find((o) => o.kind === n.kind)?.label}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
