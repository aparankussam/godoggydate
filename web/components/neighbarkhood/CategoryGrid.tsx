'use client';
// web/components/neighbarkhood/CategoryGrid.tsx
// The home screen's category tiles, the same tiles in a sheet, and the bar that
// stands in for the grid once it has scrolled away.
// Mirrors mobile/components/neighbarkhood/CategoryGrid.tsx.

import { useEffect, useId, useRef } from 'react';
import Link from 'next/link';
import { Icon, type IconName } from '../icons';
import HeaderLinks from './HeaderLinks';

export interface Tile {
  type: string;
  label: string;
  icon: IconName;
  /** Undefined until the counts arrive. */
  count?: number;
  newCount: number;
  empty: boolean;
  detail: string;
}

const TILE = 'flex h-[74px] w-full min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-brown';

function TileBody({ tile }: { tile: Tile }) {
  const all = tile.type === 'all';
  return (
    <>
      <span className={`relative flex h-[46px] w-[46px] items-center justify-center rounded-full border-2 border-brown ${all ? 'bg-brown text-cream' : tile.empty ? 'border-dashed bg-cream-dark' : 'bg-note'}`}>
        <Icon name={tile.icon} size={24} />
        {tile.newCount > 0 && (
          <span aria-hidden="true" className="absolute -right-2.5 -top-1 h-5 min-w-[20px] rounded-[10px] border-2 border-cream bg-rose px-[5px] text-center text-[11px] font-black leading-4 text-cream">
            {tile.newCount}
          </span>
        )}
      </span>
      <span className="max-w-full truncate text-[12px] font-black">{tile.label}</span>
    </>
  );
}

/** The eight tiles. All is drawn selected: the posts below already show everything. */
export default function CategoryGrid({ tiles, onAll }: { tiles: Tile[]; onAll: () => void }) {
  return (
    <ul className="grid grid-cols-4 gap-y-1.5 rounded-[22px] border-2 border-brown bg-cream px-0.5 py-2.5">
      {tiles.map((tile) => {
        // Some detail lines (next walk, place) replace "N new", so say the badge too.
        const fresh = `${tile.newCount} new`;
        const label = tile.count === undefined
          ? tile.label
          : [`${tile.label}, ${tile.count} ${tile.count === 1 ? 'post' : 'posts'}`, tile.detail, tile.newCount > 0 && tile.detail !== fresh && fresh].filter(Boolean).join(', ');
        return (
          <li key={tile.type} className="min-w-0">
            {tile.type === 'all' ? (
              <button type="button" aria-current="true" aria-label={label} onClick={onAll} className={TILE}>
                <TileBody tile={tile} />
              </button>
            ) : (
              <Link href={`/app/pack/city/${tile.type}`} aria-label={label} className={TILE}>
                <TileBody tile={tile} />
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The grid's tiles over the page. Focus stays inside and Escape closes it. */
export function CategorySheet({ tiles, onAll, onClose }: { tiles: Tile[]; onAll: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}title`}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      // A click on the dialog itself, not on its contents, is a click on the backdrop.
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="!mx-auto !mb-0 !mt-auto w-full max-w-xl rounded-t-[22px] bg-cream-dark p-0 text-brown backdrop:bg-black/40"
    >
      <div className="space-y-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <h2 id={`${id}title`} className="font-display text-[22px] leading-none">Categories</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream">
            <Icon name="close" size={22} />
          </button>
        </div>
        <CategoryGrid tiles={tiles} onAll={onAll} />
      </div>
    </dialog>
  );
}

/** Stays at the top while the grid is out of view. */
export function CollapsedBar({ newTotal, unread, onOpen }: { newTotal: number; unread: boolean; onOpen: () => void }) {
  return (
    // No height of its own, so showing it never moves the page under the reader.
    <div className="sticky top-0 z-30 -mx-4 h-0 lg:-mx-8">
      <div className="flex items-center gap-2 border-b-2 border-brown bg-cream p-3.5">
        <button type="button" aria-haspopup="dialog" onClick={onOpen} className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-brown pl-3.5 pr-3 text-[15px] font-black text-cream">
          <Icon name="view-grid" size={18} />
          {newTotal > 0 ? `Categories · ${newTotal} new` : 'Categories'}
          <Icon name="chevron-down" size={20} />
        </button>
        <span className="flex-1" />
        <HeaderLinks unread={unread} />
      </div>
    </div>
  );
}
