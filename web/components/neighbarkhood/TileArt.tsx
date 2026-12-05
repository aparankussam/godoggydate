// web/components/neighbarkhood/TileArt.tsx
// One drawing and one tile color per kind of post and kind of place.
// Mirrors mobile/components/neighbarkhood/TileArt.tsx.

import { Icon, PawShopIcon, WalkIcon } from '../icons';
import { TEMPLATE_ICONS } from './templates';
import { PLACE_ICONS } from '../../../shared/placeIcons';
import type { PostTemplate } from '../../../shared/cityFeed';
import type { PlaceCategory } from '../../../shared/places';

export const INK = '#2A1F4A';
export const CREAM = '#FFF9EC';

export const TEMPLATE_COLORS: Record<PostTemplate, string> = {
  walk_buddy: '#CDEFD9', free_lend: '#FFE2AE', recommend: '#DCEEFB', sitter_swap: '#F3E3F7',
  ask: '#F3ECDC', heads_up: '#FFD5C2', found_dog: '#FFD9E4',
};

export const PLACE_COLORS: Record<PlaceCategory, string> = {
  vet: '#FFD5C2', groomer: '#DCEEFB', daycare: '#FFE2AE', trainer: '#F3E3F7',
  park: '#CDEFD9', petstore: '#FFD9E4', sitter: '#E4E0F5', other: '#F3ECDC',
};

export function TemplateArt({ type, color }: { type: PostTemplate | 'all' | 'mine'; color: string }) {
  return (
    <span aria-hidden="true" className="relative flex h-8 items-center justify-center" style={{ color }}>
      {type === 'all' ? <Icon name="view-grid" size={30} />
        : type === 'mine' ? <Icon name="paw" size={30} />
        : type === 'walk_buddy' ? <WalkIcon size={30} />
        : type === 'sitter_swap' ? (
          <span className="relative flex">
            <Icon name="home" size={32} />
            <span className="absolute left-1/2 top-[54%] flex -translate-x-1/2 -translate-y-1/2" style={{ color: TEMPLATE_COLORS.sitter_swap }}>
              <Icon name="paw" size={13} />
            </span>
          </span>
        ) : type === 'found_dog' ? (
          <span className="relative flex">
            <Icon name="dog" size={30} />
            <span className="absolute -bottom-1 -right-2 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[11px] font-black leading-none text-white">?</span>
          </span>
        ) : <Icon name={TEMPLATE_ICONS[type]} size={30} />}
    </span>
  );
}

export function PlaceArt({ category, color }: { category: PlaceCategory; color: string }) {
  return (
    <span aria-hidden="true" className="flex h-8 items-center justify-center" style={{ color }}>
      {category === 'petstore' ? <PawShopIcon size={32} /> : <Icon name={PLACE_ICONS[category]} size={28} />}
    </span>
  );
}
