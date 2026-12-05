'use client';
// web/components/discover/Radar.tsx
// "Who's nearby": a blue half circle with three dashed rings, a pink inner zone
// and a pulse. Dogs sit at their real distance and a random bearing, so it never
// hints where anyone lives. Mirrors mobile/components/discover/Radar.tsx.

import { useState } from 'react';
import { countLabel, inUnit, radarAngles, radarDogs, radarPoint, radarRings, RING_AT } from '../../../shared/discoverLanding';
import type { DiscoverFeedDog } from '../../lib/discover';
import { getHeroFocus, getHeroPhoto, resolveHeroIndex } from '../../lib/photos';
import { PawIcon } from '../DiscoverBits';

// Bearings last for the visit: a dog doesn't jump about between renders.
let bearings: Record<string, number> = {};

export default function Radar({ dogs, km, onDog, onMore }: {
  dogs: DiscoverFeedDog[];
  km: boolean;
  onDog: (dog: DiscoverFeedDog) => void;
  onMore: () => void;
}) {
  const { shown, extra } = radarDogs(dogs.map((dog) => ({ id: dog.id, distanceMiles: dog.distanceMiles, createdAt: dog.createdAt, dog })));
  const rings = radarRings(shown.length ? inUnit(shown[shown.length - 1].distanceMiles!, km) : null);
  bearings = radarAngles(shown.map((d) => d.id), bearings);
  const unit = km ? 'km' : 'mi';

  return (
    <div className="relative mx-auto w-full max-w-sm">
      {/* The box is the half circle (2:1); the padding keeps low tokens whole. */}
      <div className="relative pb-5">
        <div className="relative aspect-[2/1] w-full">
          <svg aria-hidden="true" viewBox="0 0 200 100" className="absolute inset-0 h-full w-full overflow-visible">
            <path d="M0 100A100 100 0 0 1 200 100Z" fill="#8FC9F2" stroke="#2A1F4A" strokeWidth="1.2" />
            <path d="M70 100A30 30 0 0 1 130 100Z" fill="#FF8FB0" opacity="0.65" />
            {RING_AT.map((at) => (
              <path key={at} d={`M${100 - at * 100} 100A${at * 100} ${at * 100} 0 0 1 ${100 + at * 100} 100`} fill="none" stroke="#2A1F4A" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 3" />
            ))}
            <path className="radar-pulse" d="M4 100A96 96 0 0 1 196 100" fill="none" stroke="#FFF9EC" strokeWidth="2.5" />
            <circle cx="100" cy="100" r="4.5" fill="#FF5C8D" stroke="#2A1F4A" strokeWidth="1.2" />
          </svg>
          {/* Ring distances, along the base. */}
          {rings.map((ring, i) => (
            <span key={ring} aria-hidden="true" className="absolute top-full mt-0.5 -translate-x-1/2 text-[10px] font-black text-brown-mid" style={{ left: `${50 + RING_AT[i] * 50}%` }}>
              {ring}{i === 2 ? ` ${unit}` : ''}
            </span>
          ))}
          <ul>
            {shown.map(({ id, dog, distanceMiles }) => {
              const at = radarPoint(inUnit(distanceMiles!, km), rings, bearings[id]);
              const away = Math.round(inUnit(distanceMiles!, km));
              return (
                <li key={id} className="absolute -translate-x-1/2 translate-y-1/2" style={{ left: `${50 + at.x * 50}%`, bottom: `${at.y * 100}%` }}>
                  <button
                    type="button"
                    onClick={() => onDog(dog)}
                    aria-label={`${dog.name}, ${away < 1 ? `under 1 ${unit}` : `${away} ${unit}`} away. Open their card`}
                    title={dog.name}
                    className="flex h-11 w-11 items-center justify-center"
                  >
                    <TokenFace dog={dog} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      {extra > 0 && (
        <button
          type="button"
          onClick={onMore}
          aria-label={`${countLabel(extra)} more ${extra === 1 ? 'dog' : 'dogs'}. Open the cards`}
          className="absolute right-0 top-0 flex h-11 min-w-11 items-center justify-center rounded-full border-2 border-brown bg-cream px-2 text-[13px] font-black text-brown"
        >
          +{countLabel(extra)}
        </button>
      )}
    </div>
  );
}

function TokenFace({ dog }: { dog: DiscoverFeedDog }) {
  const [broken, setBroken] = useState(false);
  const photo = getHeroPhoto(dog.photos, resolveHeroIndex(dog));
  return (
    <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-[3px] border-white bg-cream text-brown shadow-[0_0_0_1.5px_#2A1F4A]">
      {photo && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" onError={() => setBroken(true)} className="h-full w-full object-cover" style={{ objectPosition: getHeroFocus(dog) ?? '50% 30%' }} />
      ) : (
        <PawIcon size={20} />
      )}
    </span>
  );
}
