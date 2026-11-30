'use client';
// web/app/app/pack/dog/[uid]/page.tsx
// One dog from Neighbarkhood, with a Woof that counts like a Discover like.
// /app/pack/dog/[uid]. Mirrors mobile/app/pack/dog/[uid].tsx.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import MatchModal, { type MatchReveal } from '../../../../../components/MatchModal';
import ReportProfileMenu from '../../../../../components/ReportProfileMenu';
import SignInGate from '../../../../../components/SignInGate';
import { FitSticker, plain, vaccinationLine } from '../../../../../components/DiscoverBits';
import { LimitsBlock } from '../../../../../components/OwnerLimits';
import { Icon } from '../../../../../components/icons';
import { getFirebase } from '../../../../../shared/utils/firebase';
import { getUserDogProfile, onAuthStateChanged, toFullProfile } from '../../../../../lib/auth';
import type { User } from '../../../../../lib/auth';
import { loadDogCard, woof, type DogCard } from '../../../../../lib/dogCard';
import { ageLabel, loadFeedDog, sexLabel, sizeLabel, type DiscoverFeedDog } from '../../../../../lib/discover';
import { buildMatchReveal } from '../../../../../lib/matchReveal';
import { onTabVisible } from '../../../../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT } from '../../../../../lib/blocks';
import { getRenderablePhotos, resolveHeroIndex } from '../../../../../lib/photos';
import { trackEvent, trackFirstTime } from '../../../../../lib/analytics';
import { dogAboutText } from '../../../../../../shared/dogLabels';
import { temperamentLabel } from '../../../../../../shared/temperament';

const BUTTON = 'btn-secondary inline-flex min-h-[44px] w-full items-center justify-center disabled:cursor-default disabled:opacity-50';
const LINE = 'text-center text-[15px] font-black text-brown';

function Spinner() {
  return (
    <div className="flex items-center justify-center py-24">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={36} /></span>
    </div>
  );
}

export default function DogCardPage({ params }: { params: { uid: string } }) {
  const dogUid = params.uid;
  const router = useRouter();
  // undefined until auth answers.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const uid = user?.uid;
  const [card, setCard] = useState<DogCard | null>(null); // null while loading
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [woofing, setWoofing] = useState(false);
  const [error, setError] = useState(false);
  const [match, setMatch] = useState<{ dog: DiscoverFeedDog; reveal: MatchReveal | null } | null>(null);
  const woofingRef = useRef(false); // state alone lets a same-frame double click through
  const latest = useRef(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const closeMatch = useCallback(() => setMatch(null), []);

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  useEffect(() => onTabVisible(reload), [reload]);

  // A block, or its Undo, changes what may be shown: clear first, so a failed
  // reload can't leave a blocked member on screen.
  useEffect(() => {
    const onBlocks = () => { setCard(null); reload(); };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, [reload]);

  // Another dog or member: nothing on screen carries over.
  useEffect(() => { setCard(null); setMatch(null); setError(false); }, [uid, dogUid]);

  // A failed reload keeps what's already on screen.
  useEffect(() => {
    if (!uid) return undefined;
    const run = ++latest.current;
    setFailed(false);
    (async () => {
      try {
        const next = await loadDogCard(uid, await getUserDogProfile(uid), dogUid);
        if (run === latest.current) setCard(next);
      } catch (failure) {
        console.warn('Failed to load dog card:', failure);
        if (run === latest.current) setFailed(true);
      }
    })();
    return () => { latest.current += 1; };
  }, [uid, dogUid, version]);

  async function sendWoof(current: DogCard, dog: DiscoverFeedDog) {
    if (!uid || woofingRef.current) return;
    woofingRef.current = true;
    setWoofing(true);
    setError(false);
    try {
      const result = await woof(uid, dogUid);
      latest.current += 1; // a load still running may predate this Woof
      setCard({ ...current, state: result.isMatch ? 'matched' : 'woofed' });
      if (result.isMatch && result.matchId) {
        // Re-read the other dog, so a changed vaccination answer isn't shown stale.
        const fresh = current.saved
          ? (await loadFeedDog(toFullProfile(current.saved, uid), dogUid, current.saved).catch(() => null))?.dog ?? dog
          : dog;
        const reveal = await buildMatchReveal(uid, current.saved, dogUid, fresh.name);
        setMatch({ dog: fresh, reveal });
        const params = { match_id: result.matchId, compatibility_score: fresh.compat.score };
        trackEvent('match_created', { ...params, dog_id: dogUid, is_demo: false });
        trackFirstTime(uid, 'first_match', 'first_match', params);
      }
    } catch (failure) {
      console.warn('Failed to Woof:', failure);
      setError(true);
    } finally {
      woofingRef.current = false;
      setWoofing(false);
    }
  }

  if (user === undefined) return <Spinner />;
  if (!user) return <SignInGate title="Sign in to see this dog" />;

  function goBack() {
    if (window.history.length > 1) router.back();
    else router.replace('/app/pack?view=feed');
  }

  const dog = card?.dog;
  let body;
  if (card && !dog) {
    body = (
      <Gate heading="This profile isn’t available.">
        <button type="button" className="btn-secondary min-h-[44px] px-6" onClick={goBack}>Back</button>
      </Gate>
    );
  } else if (card && dog) {
    body = (
      <div className="space-y-3 px-4 pb-10">
        <Photos key={dog.id} dog={dog} />
        <Details card={card} dog={dog} />
        {/* Stays mounted, so what replaces the button is announced. */}
        <div aria-live="polite" className="space-y-2">
          {card.state === 'woof' && (
            <button
              type="button"
              className="btn-primary flex min-h-[56px] w-full items-center justify-center gap-2 text-xl disabled:opacity-50"
              disabled={woofing}
              onClick={() => void sendWoof(card, dog)}
            >
              <Icon name="paw" size={22} />
              {woofing ? 'Woofing…' : 'Woof'}
            </button>
          )}
          {card.state === 'woofed' && (
            <>
              <button type="button" className={`${BUTTON} chip-active`} aria-pressed="true" disabled>Woofed</button>
              <p className={LINE}>If {dog.name} woofs back, you’ll match.</p>
            </>
          )}
          {card.state === 'matched' && (
            <Link href={`/app/messages/${card.matchId}`} className={BUTTON} aria-label={`Open your chat with ${dog.name}`}>Open chat</Link>
          )}
          {card.state === 'finish_profile' && (
            <>
              <p className={LINE}>Finish your dog’s profile to Woof.</p>
              <Link href="/app/profile" className={BUTTON}>Set up my dog</Link>
            </>
          )}
        </div>
        {error && (
          <p role="alert" className="text-center text-[15px] font-black text-red-600">
            Didn’t go through. Check your connection and try again.
          </p>
        )}
      </div>
    );
  } else if (failed) {
    body = (
      <Gate heading="We couldn’t load this dog.">
        <button type="button" className="btn-secondary min-h-[44px] px-6" onClick={reload}>Try again</button>
      </Gate>
    );
  } else {
    body = <Spinner />;
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-xl">
      <header className="flex min-h-14 items-center gap-2 px-4 py-1.5">
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream text-brown shadow-[0_3px_0_rgba(42,31,74,0.28)]"
        >
          <Icon name="chevron-left" size={24} />
        </button>
        <h1 className="min-w-0 flex-1 truncate font-display text-[26px] leading-tight text-brown">{dog?.name ?? 'Dog'}</h1>
        {dog && card?.state !== 'own' && (
          <ReportProfileMenu variant="dots" targetUserId={dogUid} targetName={`${dog.name}’s human`} onBlocked={goBack} />
        )}
      </header>
      {body}
      {match && card && <MatchModal dog={match.dog} matchId={card.matchId} reveal={match.reveal} onKeepSwiping={closeMatch} keepLabel="Back to the dog" />}
    </div>
  );
}

function Photos({ dog }: { dog: DiscoverFeedDog }) {
  const row = useRef<HTMLDivElement>(null);
  const photos = getRenderablePhotos(dog.photos);
  const hero = resolveHeroIndex(dog) ?? 0;
  // Opens on the owner's cover photo. Once per dog: a reload keeps your place.
  useEffect(() => {
    const el = row.current;
    if (el) el.scrollLeft = el.clientWidth * hero;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (photos.length === 0) return null;
  return (
    <div
      ref={row}
      tabIndex={0}
      role="group"
      aria-label={`Photos of ${dog.name}`}
      className="flex snap-x snap-mandatory overflow-x-auto rounded-3xl border-2 border-brown bg-cream-dark"
    >
      {photos.map((url, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${i}:${url}`}
          src={url}
          alt={`Photo ${i + 1} of ${photos.length} of ${dog.name}`}
          className="aspect-square w-full flex-none snap-center object-cover"
        />
      ))}
    </div>
  );
}

function Details({ card, dog }: { card: DogCard; dog: DiscoverFeedDog }) {
  const own = card.state === 'own';
  const facts = [dog.breed, [ageLabel(dog.age), sizeLabel(dog.size), sexLabel(dog.sex)].filter(Boolean).join(' · ')]
    .filter(Boolean).join('  ·  ');
  const plays = [...(dog.playStyles ?? []).slice(0, 2), ...(dog.temperament ?? []).slice(0, 1).map(temperamentLabel)]
    .map(plain).filter(Boolean).join(' · ');
  const about = dogAboutText(dog);
  return (
    <section className="card space-y-2.5 p-4 text-brown [overflow-wrap:anywhere]">
      <h2 className="font-display text-[28px] leading-tight">{dog.name}</h2>
      <p className="whitespace-pre-wrap text-[15px] font-black">{facts}</p>
      {plays && <p className="text-[14px] font-bold text-brown-mid">{plays}</p>}
      {about && <p className="whitespace-pre-line text-[16px] font-bold">{about}</p>}
      {!own && (
        <>
          {/* Without a finished dog of your own there is nothing to fit against. */}
          {card.state !== 'finish_profile' && (
            <>
              <FitSticker compat={dog.compat} />
              <LimitsBlock compat={dog.compat} ownerName={dog.name} />
            </>
          )}
          <p className="text-[14px] font-bold text-brown-mid">{vaccinationLine(dog)}</p>
        </>
      )}
    </section>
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
