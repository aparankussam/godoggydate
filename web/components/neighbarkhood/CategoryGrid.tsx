'use client';
// web/components/neighbarkhood/CategoryGrid.tsx
// The home screen's category tiles, the same tiles in a sheet, and the bar that
// stands in for the grid once it has scrolled away.
// Mirrors mobile/components/neighbarkhood/CategoryGrid.tsx.

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from '../icons';
import MyBarksButton from './MyBarksButton';
import { CREAM, INK, TEMPLATE_COLORS, TemplateArt } from './TileArt';
import { GRID_ORDER, gridNewTotal, isTileEmpty, POST_TEMPLATES, tileDetail, tileLabel } from '../../../shared/cityFeed';
import type { CategoryCounts, FeedFilter } from '../../../shared/cityFeed';

interface GridProps {
  /** Null until the counts arrive. */
  counts: CategoryCounts | null;
  /** The number on the My Barks tile. */
  barksNew: number;
  selected: FeedFilter;
  onPress: (type: FeedFilter) => void;
}

const TILE = 'relative flex aspect-square w-full min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-brown p-1 text-brown';

function tileColors(type: FeedFilter) {
  if (type === 'all') return { backgroundColor: INK, color: CREAM };
  return { backgroundColor: type === 'mine' ? CREAM : TEMPLATE_COLORS[type], color: INK };
}

function tileFor(type: FeedFilter, counts: CategoryCounts | null, barksNew: number) {
  if (type === 'mine') {
    return { label: 'My Barks', newCount: barksNew, empty: false, spoken: barksNew > 0 ? `My Barks, ${barksNew} new` : 'My Barks' };
  }
  if (type === 'all') {
    const newCount = gridNewTotal(counts);
    const detail = !counts ? '' : counts.all === 0 ? 'Nothing yet' : newCount > 0 ? `${newCount} new` : 'Nothing new';
    return { label: 'All', newCount, empty: false, spoken: tileLabel('All', counts?.all, detail, newCount) };
  }
  const c = counts?.byTemplate[type];
  const label = POST_TEMPLATES[type].label;
  const newCount = c?.newCount ?? 0;
  const detail = c ? tileDetail(type, c.count, c.newCount, c.newest, Date.now()) : '';
  return { label, newCount, empty: !!c && isTileEmpty(type, c.count), spoken: tileLabel(label, c?.count, detail, newCount) };
}

/** The eight tiles; the one whose posts are below is ringed. */
export default function CategoryGrid({ counts, barksNew, selected, onPress }: GridProps) {
  return (
    <ul className="mx-auto grid w-full max-w-md grid-cols-4 gap-2">
      {GRID_ORDER.map((type) => {
        const tile = tileFor(type, counts, barksNew);
        return (
          <li key={type} className="min-w-0">
            <button
              type="button" aria-pressed={selected === type} aria-label={tile.spoken} onClick={() => onPress(type)}
              className={`${TILE} ${selected === type ? 'ring-[3px] ring-brown ring-offset-2 ring-offset-cream' : ''}`} style={tileColors(type)}
            >
              <span className={tile.empty ? 'opacity-[0.45]' : ''}>
                <TemplateArt type={type} color={tileColors(type).color} />
              </span>
              <span className="max-w-full break-words text-center text-[12px] font-black leading-tight">{tile.label}</span>
              {tile.newCount > 0 && (
                <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 h-5 min-w-[20px] rounded-[10px] border-2 border-cream bg-rose px-[5px] text-center text-[11px] font-black leading-4 text-cream">
                  {tile.newCount}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The grid's tiles over the page. Focus stays inside and Escape closes it. */
export function CategorySheet({ onClose, ...grid }: GridProps & { onClose: () => void }) {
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
        <CategoryGrid {...grid} />
      </div>
    </dialog>
  );
}

/** Stays at the top while the grid is out of view. */
export function CollapsedBar({ newTotal, barks, siren, onOpen, onBarks }: {
  newTotal: number; barks: number; siren?: ReactNode; onOpen: () => void; onBarks: () => void;
}) {
  return (
    // No height of its own, so showing it never moves the page under the reader.
    <div className="sticky top-0 z-30 -mx-4 h-0 lg:-mx-8">
      <div className="flex flex-wrap items-center gap-2 border-b-2 border-brown bg-cream p-3.5 max-[399px]:gap-1.5 max-[399px]:px-2">
        <button type="button" aria-haspopup="dialog" onClick={onOpen} className="flex min-h-[44px] flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-brown pl-3.5 pr-3 max-[399px]:pl-3 max-[399px]:pr-2 text-left text-[15px] font-black leading-tight text-cream">
          <span className="max-[399px]:hidden"><Icon name="view-grid" size={18} /></span>
          <span>Categories{newTotal > 0 && <span className="max-[399px]:sr-only"> · {newTotal} new</span>}</span>
          <Icon name="chevron-down" size={20} />
        </button>
        <div className="ml-auto flex items-center gap-2 max-[399px]:gap-1.5">
          {siren}
          <MyBarksButton count={barks} onPress={onBarks} />
        </div>
      </div>
    </div>
  );
}
