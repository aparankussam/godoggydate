'use client';
// web/components/discover/Radar.tsx
// "Who's nearby": a blue half circle with three dashed rings, a pink inner zone
// and a pulse. Cartoon dogs with a photo-and-name badge sit at their real
// distance and a random bearing, so it never hints where anyone lives. Mirrors
// mobile/components/discover/Radar.tsx.

import { useEffect, useRef, useState } from 'react';
import { countLabel, inUnit, radarAngles, radarDogs, radarPoint, radarRings, RING_AT } from '../../../shared/discoverLanding';
import { isNewDog } from '../../../shared/cartoonDog';
import { PawIcon } from '../DiscoverBits';
import CartoonDog from './CartoonDog';

export interface RadarDog {
  id: string;
  name: string;
  size?: string;
  distanceMiles: number;
  joinedAt?: number;
  photo: string | null;
  focus?: string;
  /** Already matched: not one of the dogs to meet. */
  matched?: boolean;
  /** Has a live Walkies bark. */
  walking?: boolean;
}

// Bearings last for the visit: a dog doesn't jump about between renders.
let bearings: Record<string, number> = {};

export default function Radar({ dogs, km, onDog, onMore }: {
  /** The dogs to meet, and any matched dogs in range. */
  dogs: RadarDog[];
  km: boolean;
  onDog: (dog: RadarDog) => void;
  onMore: () => void;
}) {
  const closest = radarDogs(dogs).shown;
  const rings = radarRings(closest.length ? inUnit(closest[closest.length - 1].distanceMiles, km) : null);
  bearings = radarAngles(closest.map((d) => ({ id: d.id, distance: inUnit(d.distanceMiles, km) })), rings, bearings);
  const shown = closest.filter((d) => d.id in bearings);
  const extra = dogs.filter((d) => !d.matched).length - shown.filter((d) => !d.matched).length;
  const unit = km ? 'km' : 'mi';
  const now = Date.now();

  // The dogs move only while the radar is on screen.
  const box = useRef<HTMLDivElement>(null);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const watch = new IntersectionObserver(([entry]) => setMoving(entry.isIntersecting));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  return (
    <div ref={box} data-moving={moving} className="relative mx-auto w-full max-w-sm">
      {/* The box is the half circle (2:1); the padding keeps tokens whole. */}
      <div className="relative pb-7 pt-5">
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
            <span key={ring} aria-hidden="true" className="absolute top-full mt-3 -translate-x-1/2 whitespace-nowrap text-[10px] font-black text-brown-mid" style={{ left: `${50 + RING_AT[i] * 50}%` }}>
              {ring}{i === 2 ? ` ${unit}` : ''}
            </span>
          ))}
          <ul>
            {shown.map((dog) => {
              const at = radarPoint(inUnit(dog.distanceMiles, km), rings, bearings[dog.id]);
              const away = Math.round(inUnit(dog.distanceMiles, km));
              const sparkling = isNewDog(dog.joinedAt, now);
              const notes = [dog.matched ? 'matched' : '', dog.walking ? 'out for walkies' : '', sparkling ? 'new here' : ''].filter(Boolean);
              return (
                // Closer to the base draws on top.
                <li key={dog.id} className="absolute -translate-x-1/2 translate-y-1/2" style={{ left: `${50 + at.x * 50}%`, bottom: `${at.y * 100}%`, zIndex: Math.round((1 - at.y) * 100) }}>
                  <button
                    type="button"
                    onClick={() => onDog(dog)}
                    aria-label={`${[dog.name, ...notes].join(', ')}, ${away < 1 ? `under 1 ${unit}` : `${away} ${unit}`} away. Open their ${dog.matched ? 'page' : 'card'}`}
                    className="flex min-h-11 min-w-11 flex-col items-center"
                  >
                    {/* Dogs face the middle. */}
                    <span className={`flex h-[34px] items-end ${at.x > 0 ? '-scale-x-100' : ''}`}>
                      <CartoonDog id={dog.id} size={dog.size} matched={dog.matched} walking={dog.walking} sparkling={sparkling} moving={moving} />
                    </span>
                    <Badge dog={dog} />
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

function Badge({ dog }: { dog: RadarDog }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="-mt-0.5 flex max-w-[68px] items-center gap-1 rounded-full border-[1.5px] border-brown bg-cream py-px pl-px pr-1.5 text-brown">
      <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-note">
        {dog.photo && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={dog.photo} alt="" onError={() => setBroken(true)} className="h-full w-full object-cover" style={{ objectPosition: dog.focus }} />
        ) : (
          <PawIcon size={11} />
        )}
      </span>
      <span className="truncate text-[10px] font-black leading-4">{dog.name}</span>
    </span>
  );
}
