'use client';
// web/components/discover/Landing.tsx
// What Discover opens on, and what it shows when the cards run out: the logo, a
// due reminder, a greeting, the radar and its one button, fresh barks and new
// toys. Mirrors mobile/components/discover/Landing.tsx.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import './discover.css';
import AnimatedLogo from '../AnimatedLogo';
import TodayPanel from '../TodayPanel';
import { Icon } from '../icons';
import { PawIcon, Tape } from '../DiscoverBits';
import Radar, { type RadarDog } from './Radar';
import { FreshBarks, NewToys } from './Strips';
import {
  countLine, greeting, landingButton, radiusText, usesKm, waitingLine,
} from '../../../shared/discoverLanding';
import type { CityPost } from '../../../shared/cityFeed';
import { DISCOVER_RADIUS_OPTIONS, milesBetween, type DiscoverDeck, type DiscoverFeedDog } from '../../lib/discover';
import { fetchMatchedDogs, type MatchedDog } from '../../lib/matchedDogs';
import { deviceLocale, loadFreshBarks, takeFirstOpenToday } from '../../lib/discoverLanding';
import { getBlockedUserIds } from '../../lib/blocks';
import { getHeroFocus, getHeroPhoto, resolveHeroIndex } from '../../lib/photos';
import type { SavedDogProfile } from '../../lib/auth';

interface Props {
  uid: string;
  profile: SavedDogProfile;
  /** Null when the first load failed. */
  deck: DiscoverDeck | null;
  /** Dogs still to meet within the radius. */
  dogs: DiscoverFeedDog[];
  /** Dogs in range that are already swiped. */
  seen: number;
  radiusMiles: number;
  onRadius: (miles: number) => void;
  /** Opens the cards, with `first` on top when given. */
  onSniff: (first?: DiscoverFeedDog) => void;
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
  uid, profile, deck, dogs, seen, radiusMiles, onRadius, onSniff,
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

  const [barks, setBarks] = useState<CityPost[]>([]);
  useEffect(() => {
    if (!city) return;
    let active = true;
    getBlockedUserIds(uid)
      .then((blocked) => loadFreshBarks(city, blocked))
      .then(({ open }) => { if (active) setBarks(open.slice(0, 4)); })
      .catch(() => { /* the strip stays hidden */ });
    return () => { active = false; };
  }, [uid, city]);

  // Matched dogs aren't in the deck; the radar shows the ones in range wagging.
  const [matches, setMatches] = useState<MatchedDog[]>([]);
  useEffect(() => {
    let active = true;
    void fetchMatchedDogs(uid).then((list) => { if (active) setMatches(list); });
    return () => { active = false; };
  }, [uid]);

  const router = useRouter();
  const measured = deck?.scope === 'radius';
  // What these dogs were loaded with: a newer choice may not have landed yet.
  const loadedRadius = deck?.radiusMiles ?? radiusMiles;
  const walkers = new Set(barks.filter((p) => p.template === 'walk_buddy').map((p) => p.authorUid));
  const radarDog = (d: { id: string; name: string; size?: string; distanceMiles: number; joinedAt?: number; photos?: string[]; coverPhotoIndex?: number | null; coverFocusX?: number | null; coverFocusY?: number | null; ai?: SavedDogProfile['ai'] }): RadarDog => ({
    id: d.id, name: d.name, size: d.size, distanceMiles: d.distanceMiles, joinedAt: d.joinedAt,
    photo: getHeroPhoto(d.photos, resolveHeroIndex(d)), focus: getHeroFocus(d), walking: walkers.has(d.id),
  });
  const nearbyMatches = measured ? matches.flatMap(({ dogId, name, profile: other }) => {
    if (!other || other.memorialSince || dogs.some((d) => d.id === dogId)) return [];
    const distanceMiles = milesBetween(profile, other);
    if (distanceMiles < 0 || distanceMiles > loadedRadius) return [];
    return [{ ...radarDog({ ...other, id: dogId, name, distanceMiles, joinedAt: other.createdAt }), matched: true }];
  }) : [];
  // A dog with no measured distance (-1) is never placed; it counts towards "+N".
  const radar = [...dogs.map((d) => ({ ...radarDog(d), distanceMiles: measured ? d.distanceMiles : -1 })), ...nearbyMatches];
  const within = measured ? dogs.filter((d) => d.distanceMiles >= 0).length : 0;
  const others = measured ? dogs.filter((d) => d.distanceMiles < 0) : dogs;
  const place = others.length && others.every((d) => d.locality === 'city')
    ? deck?.viewerCity ?? 'your city'
    : (measured || deck?.scope === 'state' ? deck?.viewerState : deck?.viewerCity) ?? 'your area';
  const range = measured ? `within ${radiusText(loadedRadius, km)}` : null;
  const line = deck && deck.scope !== 'none'
    ? countLine({ within, elsewhere: dogs.length - within, range, place, seen })
    : null;
  const button = deck && deck.scope !== 'none'
    ? landingButton({ dogs: dogs.length, fartherMiles: measured ? deck.beyondRadiusMiles : [], radiusMiles: loadedRadius, options: DISCOVER_RADIUS_OPTIONS, waitlisted })
    : null;
  const waiting = waitingLine(dogs.length, barks.length);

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

      {deck && (
        <section aria-labelledby="whos-nearby" className="mt-4 rounded-[18px] border-2 border-brown bg-cream px-3 pb-2 pt-3 shadow-[0_5px_0_rgba(42,31,74,0.15)]">
          <h2 id="whos-nearby" className="mb-2 font-display text-[22px] leading-none">Who’s nearby</h2>
          <Radar
            dogs={radar}
            km={km}
            onDog={(dog) => (dog.matched ? router.push(`/app/pack/dog/${dog.id}`) : onSniff(dogs.find((d) => d.id === dog.id)))}
            onMore={() => onSniff()}
          />
          {line && <p data-testid="radar-count" className="mt-1 text-center text-[15px] font-black">{line}</p>}
          {measured && (
            <div className="text-center">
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
        </section>
      )}

      {button && (
        <div className="mt-4 flex flex-col items-center">
          {button.kind === 'sniff' || button.kind === 'widen' ? (
            <button
              type="button"
              onClick={() => { if (button.kind === 'widen') onRadius(button.miles); onSniff(); }}
              className="btn-primary flex h-14 w-full items-center justify-center gap-2.5 px-4 pb-1 font-display text-[24px] leading-none"
            >
              <PawIcon size={22} /> Start sniffing
            </button>
          ) : button.kind === 'waitlist' ? (
            <>
              <button type="button" disabled={waitlistBusy} onClick={onJoinWaitlist} className="btn-primary flex min-h-14 w-full items-center justify-center gap-2.5 px-4 pb-1 text-[18px] font-black leading-tight disabled:opacity-60">
                <Icon name="bell" size={22} /> {waitlistBusy ? 'Adding you…' : 'Tell me when neighbors join'}
              </button>
              {!waitlistNote && pushAvailable && <p className="mt-2 text-center text-[13px] font-extrabold">We’ll send one notification when a neighbor joins.</p>}
            </>
          ) : (
            <button
              type="button" disabled={waitlistBusy} onClick={onLeaveWaitlist}
              data-testid="waitlist-joined" aria-label="Neighbor alerts on. Turn off"
              className="flex min-h-[44px] items-center gap-2 rounded-full border-2 border-[#27500A] bg-[#EAF3DE] px-4 text-[14px] font-black text-[#27500A] disabled:opacity-60"
            >
              <Icon name="bell" size={18} /> Neighbor alerts on
            </button>
          )}
          {waitlistNote && <p role="status" className="mt-2 text-center text-[13px] font-extrabold">{waitlistNote}</p>}
        </div>
      )}

      {skippedCount > 0 && (
        <div className="mt-3 flex justify-center">
          <button type="button" disabled={skippedBusy} onClick={onSniffAgain} className="chip min-h-[44px] px-4 text-[13px] font-black disabled:opacity-60">
            {skippedCount} skipped · Sniff again
          </button>
        </div>
      )}

      {notice}
      <FreshBarks barks={barks} />
      <NewToys uid={uid} dogName={dogName} />
      {footer}
    </div>
  );
}
