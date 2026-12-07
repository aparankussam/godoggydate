'use client';
// web/components/playroom/TodayCard.tsx
// The Playroom's first card: today's Barkle (the daily habit), then "{dog}'s
// pick": one untried toy in the dog's own voice, beside a lap ring of 15 ticks
// (one per toy) with the dog's own photo running round it. Replaces the old
// row of dots. Mirrors mobile/components/playroom/TodayCard.tsx.

import Link from 'next/link';
import { CHARM_LIST, charmLabel, charmVoiceLine, type CharmInfo } from '../../../shared/charms';
import { Icon } from '../icons';

const RING = 84;
const RADIUS = 33;
const TICKS = CHARM_LIST.length;

export default function TodayCard({
  dogName,
  photo,
  streakLine,
  onPlayBarkle,
  pick,
  onTryPick,
  onPlayAgain,
  earned,
}: {
  dogName: string;
  photo: string | null;
  streakLine: string;
  onPlayBarkle: () => void;
  pick: CharmInfo | null;
  onTryPick: (charm: CharmInfo) => void;
  onPlayAgain: () => void;
  earned: string[];
}) {
  const tried = CHARM_LIST.filter((c) => earned.includes(c.id)).length;
  return (
    <section className="space-y-2.5 rounded-[1.5rem] border-2 border-brown bg-paper p-4 shadow-[0_6px_0_rgba(42,31,74,0.14)]">
      <p className="text-xs font-extrabold uppercase tracking-[0.08em] text-rose">Today in the Playroom</p>

      <div data-tour-target="play-barkle" className="flex items-center gap-3">
        <h2 className="min-w-0 flex-1 font-display text-xl leading-tight text-brown">{streakLine}</h2>
        <Link href="/barkle" onClick={onPlayBarkle} className="btn-secondary px-4 py-1.5 text-sm">
          Play
        </Link>
      </div>

      <div className="border-t-2 border-border" />

      <p className="text-xs font-black uppercase tracking-[0.05em] text-rose">{dogName}&apos;s pick</p>
      <div className="flex items-center gap-3">
        <LapRing tried={tried} photo={photo} done={!pick} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl leading-tight text-brown">{pick ? charmLabel(pick, dogName) : 'Lap done!'}</p>
          <p className="mt-0.5 text-[13px] italic leading-snug text-brown-mid">
            &ldquo;{pick ? charmVoiceLine(pick, dogName) : 'I tried everything. Again, please.'}&rdquo;
          </p>
        </div>
      </div>
      {pick ? (
        <button type="button" onClick={() => onTryPick(pick)} className="btn-primary block w-full py-2.5 text-sm">
          Try it
        </button>
      ) : (
        <button type="button" onClick={onPlayAgain} className="btn-primary block w-full py-2.5 text-sm">
          Play a favorite again
        </button>
      )}
    </section>
  );
}

function LapRing({ tried, photo, done }: { tried: number; photo: string | null; done: boolean }) {
  const c = RING / 2;
  const angle = (i: number) => (i / TICKS) * 2 * Math.PI - Math.PI / 2;
  const at = (i: number, r: number) => ({ x: c + r * Math.cos(angle(i)), y: c + r * Math.sin(angle(i)) });
  const runner = at(done || tried === 0 ? 0 : tried - 1, RADIUS);
  return (
    <div className="relative shrink-0" style={{ width: RING, height: RING }} role="img" aria-label={`${tried} of ${TICKS} toys tried`}>
      <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} aria-hidden="true">
        {CHARM_LIST.map((charm, i) => {
          const p = at(i, RADIUS);
          return (
            <rect
              key={charm.id}
              x={p.x - 5} y={p.y - 3.5} width={10} height={7} rx={3.5}
              fill={done || i < tried ? '#FFC56B' : '#A7D5F5'}
              transform={`rotate(${(i / TICKS) * 360} ${p.x} ${p.y})`}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {done ? (
          <Icon name="trophy" size={26} className="text-amber-spine" />
        ) : (
          <>
            <span className="font-black text-lg leading-5 text-brown">{tried}</span>
            <span className="text-[10px] font-bold text-brown-mid">of {TICKS}</span>
          </>
        )}
      </div>
      <div
        className="absolute flex h-[26px] w-[26px] items-center justify-center overflow-hidden rounded-full border-2 border-brown bg-kraft"
        style={{ left: runner.x - 13, top: runner.y - 13 }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <span className="text-[13px]">🐶</span>}
      </div>
    </div>
  );
}
