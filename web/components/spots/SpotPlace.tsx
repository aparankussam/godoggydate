'use client';
// web/components/spots/SpotPlace.tsx
// A Sniff Spots business's page: score first, a movable map and Directions,
// howls, a park's Pack Days and "Report this place".
// Mirrors mobile/app/places/[id].tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import HowlList from './HowlList';
import PackDaysHere from './PackDaysHere';
import SpotMap from './SpotMap';
import { Icon } from '../icons';
import { ScoreBar, VoteButton } from './SpotPoll';
import { useBlocked, useSpotDetails, useWatch } from './hooks';
import { watchSpot } from '../../lib/spots';
import { listCityPackDays, placeErrorMessage, reportPlace, type CityPackDay } from '../../lib/places';
import { getUserDogProfile } from '../../lib/auth';
import { packDayParkNamed, PLACE_CATEGORIES, type PackDayPark } from '../../../shared/places';
import { countsLine, directionsUrl, scoreFrom, scoreLabel } from '../../../shared/spotCards';
import type { Spot } from '../../../shared/spots';

export default function SpotPlace({ uid, spotId }: { uid: string; spotId: string }) {
  const { value: spot, failed, retry } = useWatch<Spot | null>(spotId, (next, fail) => watchSpot(spotId, next, fail));
  const details = useSpotDetails(spot ? [spot] : []);
  const info = details.found.get(spotId);
  const blocked = useBlocked(uid);
  const [park, setPark] = useState<PackDayPark<CityPackDay> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const parkName = spot?.category === 'park' ? info?.name : undefined;

  useEffect(() => {
    if (!parkName) return undefined;
    let active = true;
    // Pack Days are listed by the member's own city; a bonus, so a failure shows none.
    void getUserDogProfile(uid)
      .then((dog) => (dog?.city?.trim() ? listCityPackDays(dog.city.trim()) : []))
      .then((events) => { if (active) setPark(packDayParkNamed(events, parkName, Date.now()) ?? null); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [uid, parkName]);

  if (failed) {
    return (
      <div className="card space-y-2 p-4">
        <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load this place. Check your connection and try again.</p>
        <button type="button" className="chip min-h-[44px] px-4" onClick={retry}>Try again</button>
      </div>
    );
  }
  if (spot === undefined) return <p role="status" className="py-6 text-center font-extrabold text-brown-mid">Loading…</p>;
  if (spot === null) return <p className="card p-4 text-[15px] font-extrabold text-brown-mid">This place isn’t listed any more.</p>;

  return (
    <>
      {!!details.error && (
        <div className="card space-y-2 p-4">
          <p role="alert" className="text-[15px] font-black text-brown">{placeErrorMessage(details.error, 'We couldn’t get this listing from Apple Maps. Try again.')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="chip min-h-[44px] px-4" onClick={details.retry}>Try again</button>
            {/* A member with no city is refused the lookup; retrying alone can't help. */}
            <Link href="/app/profile" className="chip inline-flex min-h-[44px] items-center px-4">Go to my dog’s profile</Link>
          </div>
        </div>
      )}
      {info === undefined && !details.error && <p role="status" className="text-center font-extrabold text-brown-mid">Looking up the listing…</p>}
      {info !== undefined && (
        <div className="card space-y-2 p-4">
          <p className="text-[12px] font-black uppercase tracking-wide text-brown-mid">{PLACE_CATEGORIES[spot.category]?.label}</p>
          <h2 className="break-words font-display text-[24px] leading-tight text-brown">{info?.name ?? 'Listing unavailable'}</h2>
          <p className="break-words text-[13px] font-semibold text-brown-mid">{info ? info.address : 'Apple Maps has no details for this one right now.'}</p>
          <p className="flex flex-wrap items-baseline gap-x-2 text-brown">
            <span className="font-display text-[34px] leading-none">{scoreLabel(spot)}</span>
            <span className="text-[15px] font-black">{scoreFrom(spot)}</span>
          </p>
          <ScoreBar spot={spot} />
          <p className="text-[13px] font-semibold text-brown-mid">{countsLine(spot, !blocked || blocked.size > 0)}</p>
          <VoteButton uid={uid} spot={spot} name={info?.name ?? 'this listing'} />
          {!!spot.businessId && (
            <Link href={`/app/business/${spot.businessId}`} className="btn-primary flex min-h-[48px] w-full items-center justify-center">Book</Link>
          )}
        </div>
      )}
      {info && <SpotMap movable points={[{ lat: info.lat, lng: info.lng, title: info.name }]} />}
      {/* The ID alone is enough, so a failed lookup still leaves a way there; not when Apple lists nothing. */}
      {info !== null && !!spot.placeIds[0] && (
        <a href={directionsUrl(info?.placeId ?? spot.placeIds[0])} target="_blank" rel="noopener noreferrer" className="btn-secondary inline-flex min-h-[44px] items-center gap-2 px-4 py-1.5 text-[15px]">
          <Icon name="directions" size={20} />
          Directions
        </a>
      )}
      {/* Howls stay readable, and disputable, without the listing. */}
      {blocked && (info !== undefined || !!details.error) && <HowlList uid={uid} spotId={spotId} name={info?.name ?? 'this listing'} blocked={blocked} />}
      {spot.category === 'park' && info && <PackDaysHere park={park} />}
      <button
        type="button" className="btn-secondary min-h-[44px] px-4 py-1.5 text-[15px]"
        onClick={() => void reportPlace(uid, spotId).then((ok) => setNotice(ok ? 'Report sent. Thanks, we review every report within 24 hours.' : 'That didn’t go through. Please check your connection and try again.'))}
      >
        Report this place
      </button>
      {notice && <p role="status" className="text-[15px] font-extrabold text-brown-mid">{notice}</p>}
    </>
  );
}
