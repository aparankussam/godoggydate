// web/components/SirenBadge.tsx
// The lost-dog siren in its circle. `live` (a fresh alert) swaps its red and
// white; the words beside it never move. Mirrors mobile/components/SirenBadge.tsx.

import { SirenIcon } from './icons';

export default function SirenBadge({ live }: { live: boolean }) {
  return (
    <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-full border-2 border-white bg-red-600 text-white ${live ? 'animate-lost-siren' : ''}`}>
      <SirenIcon size={22} />
    </span>
  );
}
