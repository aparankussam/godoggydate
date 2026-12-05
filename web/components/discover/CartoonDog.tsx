'use client';
// web/components/discover/CartoonDog.tsx
// A radar dog drawn from shared/cartoonDog.ts. CSS swings the parts; discover.css
// pauses them off screen and stops them with reduce motion. Mirrors
// mobile/components/discover/CartoonDog.tsx.

import { useEffect, useState, type CSSProperties } from 'react';
import {
  coatFor, DOG_BOX, DOG_COLORS, DOG_MOVES, DOG_PARTS, dogScale, meaningfulMove, nextIdle,
  type DogMove, type Swing,
} from '../../../shared/cartoonDog';

function swing(s: Swing | undefined, pivot: readonly [number, number]): CSSProperties {
  const origin = `${pivot[0]}px ${pivot[1]}px`;
  if (!s) return { transformOrigin: origin };
  const at = (i: 0 | 1) => `translate(${s.x?.[i] ?? 0}px, ${s.y?.[i] ?? 0}px) rotate(${s.r?.[i] ?? 0}deg)`;
  return { transformOrigin: origin, '--from': at(0), '--to': at(1), animationDuration: `${s.ms}ms` } as CSSProperties;
}

export default function CartoonDog({ id, size, matched, walking, sparkling, moving }: {
  id: string;
  size?: string;
  matched?: boolean;
  walking?: boolean;
  sparkling?: boolean;
  /** False while the radar is off screen. */
  moving: boolean;
}) {
  const [idle, setIdle] = useState<DogMove>('rest');
  const meaning = meaningfulMove({ matched, walking });
  useEffect(() => {
    if (meaning || !moving || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let move: DogMove = 'rest';
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const next = nextIdle(move);
      move = next.move;
      setIdle(move);
      timer = setTimeout(step, next.ms);
    };
    // Start at different moments, so the dogs don't move in step.
    timer = setTimeout(step, Math.random() * 2000);
    return () => clearTimeout(timer);
  }, [meaning, moving]);

  const move = meaning ?? idle;
  const swings = DOG_MOVES[move];
  const colors = { ...coatFor(id), ...DOG_COLORS };
  const scale = dogScale(size);

  return (
    <svg aria-hidden="true" width={DOG_BOX.w * scale} height={DOG_BOX.h * scale} viewBox={`0 0 ${DOG_BOX.w} ${DOG_BOX.h}`} className="overflow-visible">
      {walking && !matched && (
        <g fill="none" stroke={DOG_COLORS.ink} strokeWidth="1.2">
          <path d="M36 21Q48 20 50 2" />
          <circle cx="50" cy="0" r="2.5" />
        </g>
      )}
      <g key={move} className={swings.all ? 'dog-swing' : undefined} style={swing(swings.all, [24, 34])}>
        {DOG_PARTS.map(({ part, pivot, shapes }) => (
          <g key={part} className={swings[part] ? 'dog-swing' : undefined} style={swing(swings[part], pivot)}>
            {shapes.map((s, i) => (
              <rect
                key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill={colors[s.color]}
                stroke={s.outline ? DOG_COLORS.ink : undefined} strokeWidth={s.outline ? 1 : undefined}
                transform={s.tilt ? `rotate(${s.tilt} ${s.x + s.w / 2} ${s.y + s.h})` : undefined}
              />
            ))}
          </g>
        ))}
      </g>
      {move === 'sniff' && [0, 1, 2].map((i) => (
        <circle key={i} className="dog-puff" cx={50 + i * 3} cy={30 - i * 3} r={1.6 + i * 0.5} fill="#FFF9EC" style={{ animationDelay: `${i * 180}ms` }} />
      ))}
      {matched && <path className="dog-twinkle" d="M24 4c-4-3-7-5-7-8a3.5 3.5 0 0 1 7-1 3.5 3.5 0 0 1 7 1c0 3-3 5-7 8z" fill={DOG_COLORS.collar} stroke={DOG_COLORS.ink} strokeWidth="0.8" />}
      {sparkling && [[4, 6], [46, 0]].map(([x, y], i) => (
        <path key={i} className="dog-twinkle" style={{ animationDelay: `${i * 500}ms` }} d={`M${x} ${y - 5}l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4z`} fill="#FFC56B" stroke={DOG_COLORS.ink} strokeWidth="0.7" />
      ))}
    </svg>
  );
}
