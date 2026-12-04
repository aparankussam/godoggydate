'use client';
// web/app/app/pack/pick/[id]/page.tsx
// The poster picks who gets a post, which opens a private chat with them.
// /app/pack/pick/[id]. Mirrors mobile/app/pack/pick/[id].tsx.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ConfirmDialog from '../../../../../components/neighbarkhood/ConfirmDialog';
import { DogLink, DogPhoto } from '../../../../../components/neighbarkhood/PostCard';
import ReportProfileMenu from '../../../../../components/ReportProfileMenu';
import SignInGate from '../../../../../components/SignInGate';
import { Icon } from '../../../../../components/icons';
import { getFirebase } from '../../../../../shared/utils/firebase';
import { onAuthStateChanged } from '../../../../../lib/auth';
import type { User } from '../../../../../lib/auth';
import { emitPostChanged, loadChat, loadPickCandidates, loadPost, onTabVisible, pickCityPost } from '../../../../../lib/cityFeed';
import { ageLabel } from '../../../../../lib/discover';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../../../../lib/blocks';
import { isPostLive, pickConfirm, pickEnding, pickLabel, shorten } from '../../../../../../shared/cityFeed';
import type { CityChat, CityPost, PostTemplate } from '../../../../../../shared/cityFeed';

const HEADINGS: Partial<Record<PostTemplate, string>> = {
  free_lend: 'Dogs who’d like it', sitter_swap: 'Neighbors who can help', found_dog: 'Might be theirs',
};

const BUTTON = 'btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 disabled:cursor-default disabled:opacity-50';

interface Loaded {
  post: CityPost;
  rows: Awaited<ReturnType<typeof loadPickCandidates>>;
  /** The pick that stands, unless that member is blocked. */
  current: CityChat | null;
}

function Spinner() {
  return (
    <div className="flex items-center justify-center py-24">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={36} /></span>
    </div>
  );
}

export default function PickPage({ params }: { params: { id: string } }) {
  const postId = params.id;
  const router = useRouter();
  // undefined until auth answers.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const uid = user?.uid;
  // undefined while loading, null when this post takes no pick from this member.
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [confirming, setConfirming] = useState<{ uid: string; name: string } | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pickingRef = useRef(false); // state alone lets a same-frame double tap through
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  useEffect(() => onTabVisible(reload), [reload]);

  // A block, or its Undo, changes who may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen.
  useEffect(() => {
    const onBlocks = () => { setData(undefined); reload(); };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, [reload]);

  // Another post or member: nothing on screen carries over.
  useEffect(() => { setData(undefined); setError(null); setConfirming(null); }, [uid, postId]);

  useEffect(() => {
    if (!uid) return undefined;
    let active = true; // a reload makes this read stale
    setFailed(false);
    (async () => {
      try {
        const [blocked, post] = await Promise.all([getBlockedUserIds(uid), loadPost(postId)]);
        const open = post && post.authorUid === uid && pickEnding(post.template)
          && !post.closedAtMs && !post.claimed && isPostLive(post, Date.now());
        if (!open) {
          if (active) setData(null);
          return;
        }
        const [rows, chat] = await Promise.all([
          loadPickCandidates(post, uid, blocked),
          post.chatId ? loadChat(post.chatId) : null,
        ]);
        const current = chat && !chat.endedAtMs && !blocked.has(chat.pickedUid) ? chat : null;
        if (active) setData({ post, rows, current });
      } catch (failure) {
        console.warn('Failed to load picks:', failure);
        if (active) setFailed(true);
      }
    })();
    return () => { active = false; };
  }, [uid, postId, version]);

  async function pick(post: CityPost, pickedUid: string) {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setPicking(pickedUid);
    setError(null);
    const result = await pickCityPost(post.id, pickedUid);
    if ('error' in result) {
      pickingRef.current = false;
      setPicking(null);
      setError(result.error);
      reload(); // they may have stopped asking, or the post may have ended
      return;
    }
    emitPostChanged(post.id, { ...post, pickedAtMs: Date.now(), chatId: result.chatId });
    // The ref stays set: this page is being replaced.
    router.replace(`/app/pack/chats/${result.chatId}`);
  }

  if (user === undefined) return <Spinner />;
  if (!user) return <SignInGate title="Sign in to pick" />;

  const back = `/app/pack/post/${postId}`;
  let body;
  if (data === null) {
    body = (
      <Gate heading="This post doesn’t take a pick right now.">
        <Link href="/app/pack?view=feed&filter=mine" className={BUTTON}>Back</Link>
      </Gate>
    );
  } else if (data) {
    body = (
      <div className="space-y-3 px-4 pb-10">
        <h2 className="font-display text-[24px] leading-tight text-brown">
          {data.post.swap === 'offer' ? 'Neighbors who said yes please' : HEADINGS[data.post.template]}
        </h2>
        {error && <p role="alert" className="text-[15px] font-black text-red-600">{error}</p>}
        {data.rows.length === 0 && <p className="card p-4 text-[15px] font-extrabold text-brown-mid">Nobody has asked yet.</p>}
        <ul className="space-y-3">
          {data.rows.map((row) => {
            const name = row.dog?.name ?? 'A neighbor’s dog';
            const facts = row.dog ? [row.dog.dog.breed, ageLabel(row.dog.dog.age)].filter(Boolean).join(' · ') : '';
            const picked = data.current?.pickedUid === row.uid;
            return (
              <li key={row.uid} className="card space-y-2.5 p-4">
                <div className="flex">
                  <DogLink
                    uid={row.uid} name={name}
                    hint={[facts, row.miles === null ? '' : `${row.miles} mi away`].filter(Boolean).join(', ') || undefined}
                  >
                    <DogPhoto dog={row.dog} />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[16px] font-black text-brown">{name}</p>
                      {facts && <p className="break-words text-[14px] font-bold text-brown-mid">{facts}</p>}
                      {row.miles !== null && <p className="text-[13px] font-bold text-brown-mid">{row.miles} mi away</p>}
                    </div>
                  </DogLink>
                </div>
                {row.reply && <p className="break-words text-[16px] font-bold text-brown">“{shorten(row.reply.text, 80)}”</p>}
                <button
                  type="button"
                  className={BUTTON}
                  aria-label={picked ? `Picked ${name}` : `Pick ${name}`}
                  aria-pressed={picked}
                  disabled={picked || picking !== null}
                  onClick={() => setConfirming({ uid: row.uid, name })}
                >
                  {picked && <Icon name="check" />}
                  {picked ? 'Picked' : picking === row.uid ? 'Picking…' : 'Pick'}
                </button>
                <ReportProfileMenu targetUserId={row.uid} targetName={name} postId={data.post.id} messageId={row.reply?.id} onBlocked={reload} />
              </li>
            );
          })}
        </ul>
        {confirming && (
          <ConfirmDialog
            {...pickConfirm(confirming.name, data.current?.pickedDogName ?? null)}
            onClose={() => setConfirming(null)}
            onConfirm={() => void pick(data.post, confirming.uid)}
          />
        )}
      </div>
    );
  } else if (failed) {
    body = (
      <Gate heading="We couldn’t load this">
        <button type="button" className={BUTTON} onClick={reload}>Try again</button>
      </Gate>
    );
  } else {
    body = <Spinner />;
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-xl">
      <header className="flex h-14 items-center gap-2 px-4">
        <Link
          href={back}
          aria-label="Back to the post"
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream text-brown shadow-[0_3px_0_rgba(42,31,74,0.28)]"
        >
          <Icon name="chevron-left" size={24} />
        </Link>
        <h1 className="font-display text-[26px] leading-none text-brown">{data ? pickLabel(data.post.template) : 'Pick who gets it'}</h1>
      </header>
      {body}
    </div>
  );
}

function Gate({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 px-8 py-16 text-center text-brown">
      <Icon name="paw" size={40} />
      <h2 className="font-display text-3xl">{heading}</h2>
      {children}
    </div>
  );
}
