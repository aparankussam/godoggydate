'use client';
// web/components/discover/Landing.tsx
// What Discover opens on, and what it shows when the cards run out: the logo, a
// due reminder, a greeting, Today's drop, one fresh bark and one toy.
// Mirrors mobile/components/discover/Landing.tsx.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import './discover.css';
import AnimatedLogo from '../AnimatedLogo';
import TodayPanel from '../TodayPanel';
import { Icon } from '../icons';
import { PawIcon, Tape } from '../DiscoverBits';
import DropStack, { type DropItem } from './DropStack';
import JoinSheet from './JoinSheet';
import { FreshBarks, NewToys } from './Strips';
import { greeting, radiusText, usesKm, waitingLine } from '../../../shared/discoverLanding';
import { dropLeft, dropTotal, dropPackDays, dropState, nextDrop, rankDropDogs, type DropRecord } from '../../../shared/todaysDrop';
import type { CityPost } from '../../../shared/cityFeed';
import type { PackDay } from '../../../shared/packDay';
import { DISCOVER_CACHE_TTL_MS, DISCOVER_RADIUS_OPTIONS, forgetPass, hasSwiped, type DiscoverDeck, type DiscoverFeedDog } from '../../lib/discover';
import { deviceLocale, loadDropRecord, loadFreshBarks, saveDropRecord, takeFirstOpenToday } from '../../lib/discoverLanding';
import { getBlockedUserIds } from '../../lib/blocks';
import { listUpcomingPackDays } from '../../lib/packDay';
import { LIKE_FAILED, PASS_FAILED, likeDog, passDog } from '../../lib/swipeActions';
import { getHeroFocus, getHeroPhoto, resolveHeroIndex } from '../../lib/photos';
import type { SavedDogProfile } from '../../lib/auth';

interface Props {
  uid: string;
  profile: SavedDogProfile;
  /** Null when the first load failed. */
  deck: DiscoverDeck | null;
  /** Dogs still to meet within the radius. */
  dogs: DiscoverFeedDog[];
  /** Unswiped dogs beyond the radius, nearest first. */
  fartherDogs: DiscoverFeedDog[];
  /** Dogs in range that are already swiped. */
  seen: number;
  radiusMiles: number;
  onRadius: (miles: number) => void;
  /** Opens the cards, with `first` on top when given. */
  onSniff: (first?: DiscoverFeedDog) => void;
  /** A dog was swiped in the drop: take it out of the deck. */
  onSwiped: (dog: DiscoverFeedDog) => void;
  onMatch: (dog: DiscoverFeedDog, matchId: string) => void;
  /** A skip taken back, or a WOOF that didn't save. */
  onRestore: (dog: DiscoverFeedDog) => void;
  onInvite: () => void;
  inviteNote: string | null;
  waitlisted: boolean;
  waitlistBusy: boolean;
  waitlistNote: string | null;
  pushAvailable: boolean;
  onJoinWaitlist: () => void;
  onLeaveWaitlist: () => void;
  skippedCount: number;
  skippedBusy: boolean;
  onSniffAgain: () => void;
  /** Anything the page has to say under the button: location prompts, errors. */
  notice?: ReactNode;
  /** Below New toys. */
  footer?: ReactNode;
}

export default function Landing({
  uid, profile, deck, dogs, fartherDogs, seen, radiusMiles, onRadius, onSniff, onSwiped, onMatch, onRestore, onInvite, inviteNote,
  waitlisted, waitlistBusy, waitlistNote, pushAvailable, onJoinWaitlist, onLeaveWaitlist,
  skippedCount, skippedBusy, onSniffAgain, notice, footer,
}: Props) {
  const km = usesKm(deviceLocale());
  const dogName = profile.name?.trim() || 'your dog';
  const photo = getHeroPhoto(profile.photos, resolveHeroIndex(profile));
  const city = profile.city?.trim() || '';
  const [showRadius, setShowRadius] = useState(false);

  // The logo plays on the first Discover open of the day, and not again.
  const [playLogo, setPlayLogo] = useState<boolean | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    setPlayLogo(takeFirstOpenToday());
  }, []);

  // A tab left open past midnight gets a new drop when it comes back; the reads
  // below repeat at most once per cache window.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') setNow(Date.now()); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, []);
  const today = new Date(now).toDateString();
  const readStamp = `${today}:${Math.floor(now / DISCOVER_CACHE_TTL_MS)}`;

  const [barks, setBarks] = useState<{ open: CityPost[]; capped: boolean }>({ open: [], capped: false });
  // Null until the first read settles: the drop isn't built without it.
  const [events, setEvents] = useState<PackDay[] | null>(null);
  const [blocked, setBlocked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    let active = true;
    const failed = () => { if (active) setEvents((prev) => prev ?? []); };
    getBlockedUserIds(uid).then((ids) => {
      if (!active) return;
      setBlocked(ids);
      listUpcomingPackDays().then((list) => { if (active) setEvents(list); }).catch(failed);
      if (city) loadFreshBarks(city, ids).then((read) => { if (active) setBarks(read); }).catch(() => { /* the bark stays hidden */ });
    }).catch(failed);
    return () => { active = false; };
  }, [uid, city, readStamp]);

  const measured = deck?.scope === 'radius';
  // What these dogs were loaded with: a newer choice may not have landed yet.
  const loadedRadius = deck?.radiusMiles ?? radiusMiles;
  // Farther dogs only when nobody has been in range at all.
  const farther = measured && dogs.length === 0 && seen === 0;
  const pool = farther ? fartherDogs : rankDropDogs(dogs);
  const days = dropPackDays(events ?? [], {
    uid, city, state: profile.state ?? '', smallDog: profile.size === 'S', blocked,
  }, Date.now());
  const poolIds = pool.map((d) => d.id);
  const dayIds = days.map((e) => e.id);

  const ready = !!deck && deck.scope !== 'none' && events !== null;
  const [stored, setStored] = useState<DropRecord | null>(() => loadDropRecord(uid));
  // What the member has used up: swiped here or in the deck, or joined.
  const acted = (stored?.ids ?? []).filter((id) => (id.startsWith('dog:')
    ? hasSwiped(uid, id.slice(4))
    : !!events?.some((e) => `day:${e.id}` === id && e.attendeeUids.includes(uid))));
  const record = ready ? nextDrop(stored, today, poolIds, dayIds, acted) : null;
  useEffect(() => {
    if (!record || record === stored) return;
    saveDropRecord(uid, record);
    setStored(record);
  }, [uid, record, stored]);

  const left = record ? dropLeft(record, poolIds, dayIds) : [];
  const items = left.flatMap((id): DropItem[] => {
    const dog = pool.find((d) => `dog:${d.id}` === id);
    if (dog) return [{ kind: 'dog', dog, outside: farther ? `Outside your ${radiusText(loadedRadius, km)}` : null }];
    const event = days.find((e) => `day:${e.id}` === id);
    return event ? [{ kind: 'day', event }] : [];
  });
  const total = record ? dropTotal(record, poolIds, dayIds) : 0;
  const state = record && dropState({
    total,
    left: left.length,
    moreDogs: dogs.filter((d) => !record.ids.includes(`dog:${d.id}`)).length,
    seen,
  });

  const [swipeError, setSwipeError] = useState<string | null>(null);
  function showSwipeError(message: string) {
    setSwipeError(message);
    setTimeout(() => setSwipeError(null), 4000);
  }
  async function swipe(dog: DiscoverFeedDog, action: 'like' | 'pass') {
    if (hasSwiped(uid, dog.ownerId)) return;
    const ctx = { currentUserId: uid, currentDogId: uid, via: 'drop' as const };
    if (action === 'pass') {
      const saved = passDog(dog, ctx, { onRestore });
      onSwiped(dog);
      if (!(await saved)) {
        forgetPass(uid, dog.ownerId);
        onRestore(dog);
        showSwipeError(PASS_FAILED);
      }
      return;
    }
    const sent = likeDog(dog, ctx);
    onSwiped(dog);
    try {
      const { matchId } = await sent;
      if (matchId) onMatch(dog, matchId);
    } catch (error) {
      console.warn('Swipe write failed:', error);
      onRestore(dog);
      showSwipeError(LIKE_FAILED);
    }
  }

  const [joining, setJoining] = useState<PackDay | null>(null);
  function joined(event: PackDay) {
    setJoining(null);
    // Going now, so it leaves the drop without waiting for the next read.
    setEvents((list) => list?.map((e) => (e.id === event.id ? { ...e, attendeeUids: [...e.attendeeUids, uid] } : e)) ?? null);
  }
  function hideDay(event: PackDay) {
    if (!record) return;
    const next = { ...record, hidden: [...record.hidden, event.id] };
    saveDropRecord(uid, next);
    setStored(next);
  }

  const router = useRouter();
  const waiting = waitingLine(dogs.length, barks.open.length);
  const secondChance = skippedCount > 0 && (
    <button type="button" disabled={skippedBusy} onClick={onSniffAgain} className="btn-secondary min-h-[44px] w-full px-4 py-2 text-[15px] disabled:opacity-60">
      Second chance · {skippedCount} skipped
    </button>
  );

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-8 pt-2">
      <div className="mx-auto aspect-[2/1] w-[184px] overflow-hidden rounded-xl">
        {playLogo !== null && <AnimatedLogo autoPlay={playLogo} loop={false} className="!h-full object-cover" />}
      </div>

      <div className="mt-2">
        <TodayPanel dogId={uid} />
      </div>

      <div className="mt-2 flex items-center gap-4">
        <figure className="polaroid-sway relative m-0 w-[84px] shrink-0 rounded-md bg-cream p-1.5 pb-3 shadow-[0_0_0_1.5px_#2A1F4A,0_8px_14px_rgba(42,31,74,0.26)]">
          <Tape className="-top-2 left-5" width={44} height={14} rotate={-4} />
          <div className="flex h-[72px] items-center justify-center overflow-hidden rounded-[3px] bg-note text-brown">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt={`Photo of ${dogName}`} className="h-full w-full object-cover" style={{ objectPosition: getHeroFocus(profile) }} />
            ) : (
              <PawIcon size={34} />
            )}
          </div>
        </figure>
        <div className="min-w-0">
          <h1 className="font-display text-[26px] leading-[1.1] [overflow-wrap:anywhere]">
            {greeting(new Date().getHours())},<br />{dogName}
          </h1>
          {waiting && <p className="mt-1 text-[14px] font-extrabold text-brown-mid">{waiting}</p>}
        </div>
      </div>

      <div className="mt-4">
        {state === 'card' && record ? (
          <DropStack
            items={items}
            total={total}
            km={km}
            onSwipe={swipe}
            onJoin={setJoining}
            onHideDay={hideDay}
            onDetails={(item) => (item.kind === 'dog' ? onSniff(item.dog) : router.push(`/app/pack/${item.event.id}`))}
          />
        ) : state === 'finished' || state === 'sniffed' ? (
          <section className="card flex flex-col items-center gap-3 px-5 py-6 text-center">
            <PawIcon size={44} />
            <h2 className="font-display text-[26px] leading-tight">{state === 'finished' ? 'That’s today’s drop' : 'You sniffed the whole block'}</h2>
            {state === 'finished' && (
              <button type="button" onClick={() => onSniff()} className="btn-primary min-h-[52px] w-full py-2">Keep sniffing</button>
            )}
            {secondChance}
            {state === 'sniffed' && measured && (
              <button type="button" onClick={() => setShowRadius(true)} className="btn-secondary min-h-[44px] w-full px-4 py-2 text-[15px]">Look farther</button>
            )}
          </section>
        ) : state === 'first' ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <Link href="/app/profile" className="card relative block w-full overflow-hidden text-brown">
              <span className="relative flex h-[clamp(200px,34dvh,320px)] items-center justify-center bg-note">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt={`Photo of ${dogName}`} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: getHeroFocus(profile) }} />
                ) : (
                  <PawIcon size={72} />
                )}
                <span className="absolute left-3 top-3 -rotate-3 rounded-full border-2 border-brown bg-cream px-3 py-1 text-[13px] font-black motion-reduce:rotate-0">First on the block</span>
              </span>
              <span className="block px-4 py-2">
                <span className="block truncate font-display text-[28px] leading-tight">{dogName}</span>
                <span className="block text-[14px] font-extrabold text-brown-mid">What neighbors see when they land</span>
              </span>
            </Link>
            {waitlisted ? (
              <button
                type="button" disabled={waitlistBusy} onClick={onLeaveWaitlist}
                data-testid="waitlist-joined" aria-label="Neighbor alerts on. Turn off"
                className="flex min-h-[44px] items-center gap-2 rounded-full border-2 border-[#27500A] bg-[#EAF3DE] px-4 text-[14px] font-black text-[#27500A] disabled:opacity-60"
              >
                <Icon name="bell" size={18} /> Neighbor alerts on
              </button>
            ) : (
              <>
                <button type="button" disabled={waitlistBusy} onClick={onJoinWaitlist} className="btn-primary flex min-h-14 w-full items-center justify-center gap-2.5 px-4 pb-1 text-[18px] font-black leading-tight disabled:opacity-60">
                  <Icon name="bell" size={22} /> {waitlistBusy ? 'Adding you…' : 'Ping me when a pup lands'}
                </button>
                {!waitlistNote && pushAvailable && <p className="text-[13px] font-extrabold">We’ll send one notification when a neighbor joins.</p>}
              </>
            )}
            {waitlistNote && <p role="status" className="text-[13px] font-extrabold">{waitlistNote}</p>}
            <button type="button" onClick={onInvite} className="btn-secondary min-h-[44px] w-full px-4 py-2 text-[15px]">Invite a dog friend</button>
            {inviteNote && <p role="status" className="text-[13px] font-extrabold">{inviteNote}</p>}
            <Link href="/app/pack/new" className="btn-secondary flex min-h-[44px] w-full items-center justify-center px-4 py-2 text-[15px]">Host a Pack Day</Link>
          </div>
        ) : null}
        {swipeError && <p role="status" className="mt-2 text-center text-[13px] font-extrabold">{swipeError}</p>}
      </div>

      {measured && (
        <div className="mt-1 text-center">
          <button type="button" onClick={() => setShowRadius((v) => !v)} aria-expanded={showRadius} className="min-h-[44px] px-3 text-[13px] font-black underline underline-offset-2">
            Within {radiusText(radiusMiles, km)}
          </button>
          {showRadius && (
            <div role="group" aria-label="Search radius" className="flex flex-wrap items-center justify-center gap-1.5 pb-1">
              {DISCOVER_RADIUS_OPTIONS.map((miles) => (
                <button
                  key={miles} type="button" aria-pressed={radiusMiles === miles}
                  onClick={() => { setShowRadius(false); onRadius(miles); }}
                  className={`chip min-h-[44px] px-3 text-xs ${radiusMiles === miles ? 'chip-active' : ''}`}
                >
                  {radiusText(miles, km)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <JoinSheet event={joining} onClose={() => setJoining(null)} onJoined={joined} />

      {notice}
      <FreshBarks barks={barks.open} capped={barks.capped} uid={uid} />
      <NewToys uid={uid} dogName={dogName} />
      {footer}
    </div>
  );
}
