'use client';
// web/components/spots/SpotPlace.tsx
// A Sniff Spots business's page: map, votes, map link, a park's Pack Days, howls
// and "Report this place".

import { useEffect, useState } from 'react';
import Link from 'next/link';
import HowlList from './HowlList';
import PackDaysHere from './PackDaysHere';
import SpotMap from './SpotMap';
import SpotRow from './SpotPoll';
import { useBlocked, useSpotDetails, useWatch } from './hooks';
import { watchSpot } from '../../lib/spots';
import { listCityPackDays, placeErrorMessage, reportPlace, type CityPackDay } from '../../lib/places';
import { getUserDogProfile } from '../../lib/auth';
import { packDayParks, placeNameSlug, type PackDayPark } from '../../../shared/places';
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
      .then((events) => { if (active) setPark(packDayParks(events, Date.now()).find((p) => p.slug === placeNameSlug(parkName)) ?? null); })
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
        <>
          {info && <SpotMap points={[{ lat: info.lat, lng: info.lng, title: info.name }]} />}
          <ul><SpotRow uid={uid} spot={spot} info={info} max={Math.max(spot.wags, spot.growls)} showType linked={false} /></ul>
        </>
      )}
      <a
        href={`https://maps.apple.com/place?place-id=${encodeURIComponent(spot.placeIds[0] ?? '')}`} target="_blank" rel="noopener noreferrer"
        className="inline-block min-h-[44px] py-2 text-[15px] font-black text-brown underline underline-offset-2"
      >
        Open in Maps
      </a>
      {spot.category === 'park' && info && <PackDaysHere park={park} />}
      {/* Howls stay readable, and disputable, without the listing. */}
      {blocked && (info !== undefined || !!details.error) && <HowlList uid={uid} spotId={spotId} name={info?.name ?? 'this listing'} blocked={blocked} />}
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
