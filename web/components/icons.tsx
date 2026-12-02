// web/components/icons.tsx
// <Icon name> draws the same shapes as the app's MaterialCommunityIcons.
// The Pupfile header icons, drawn for their real size (solid shapes, 2px+ strokes).
// The app uses PNGs exported from these same paths: mobile/assets/icons/make-icons.cjs.

import { MDI } from './mdi-paths';

export type IconName = keyof typeof MDI;

export function Icon({ name, size = 18, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={`inline-block shrink-0 align-[-0.15em] ${className}`}>
      <path d={MDI[name]} fill="currentColor" />
    </svg>
  );
}

// The two Neighbarkhood tile drawings. mobile/assets/icons/make-icons.cjs draws the same
// shapes into the app's PNGs; change both together.
/** A person walking a dog. Takes the text color. */
export function WalkIcon({ size = 30, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={(size * 52) / 38} height={size} viewBox="0 0 52 38" aria-hidden="true" className={`inline-block shrink-0 ${className}`}>
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path strokeWidth="4.2" d="M11 13 L12 22 L8 29 L6 35 M12 22 L17 28 L17 35" />
        <path strokeWidth="3.2" d="M11 14 L19 20 M11 14 L6 20" />
        <path strokeWidth="1.4" d="M19 20 Q28 30 40 22" />
        <path strokeWidth="2.8" d="M32 28 L30 35 M35 28 L36 35 M41 28 L40 35 M43 28 L46 35" />
        <path strokeWidth="2.6" d="M31 24 Q26 22 27 17" />
      </g>
      <g fill="currentColor">
        <circle cx="12" cy="6" r="4.6" /><rect x="29" y="22" width="16" height="8" rx="4" />
        <circle cx="44" cy="19" r="5" /><rect x="45" y="18" width="7" height="4.5" rx="2.2" /><path d="M41 15 L39 21 L43 20 Z" />
      </g>
    </svg>
  );
}

/** A shopfront with a striped awning and a paw, in its own colors. */
export function PawShopIcon({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={`inline-block shrink-0 ${className}`}>
      <g stroke="#2A1F4A" strokeWidth="2.6" strokeLinejoin="round">
        <rect x="11" y="25" width="42" height="33" rx="2" fill="#FFF9EC" />
        <path d="M12 8 H52 L58 22 H6 Z" fill="#FF5C8D" />
        <path d="M6 22 Q10.3 31 14.7 22 Q19 31 23.3 22 Q27.7 31 32 22 Q36.3 31 40.7 22 Q45 31 49.3 22 Q53.7 31 58 22 Z" fill="#FF5C8D" />
        <path d="M22 8 L19 22 M32 8 V22 M42 8 L45 22" fill="none" />
      </g>
      <g transform="translate(21 34) scale(1.1)" fill="#2A1F4A">
        <ellipse cx="10" cy="13.5" rx="5" ry="4.3" /><circle cx="3.6" cy="8.6" r="2.2" /><circle cx="7.4" cy="4.4" r="2.3" />
        <circle cx="12.6" cy="4.4" r="2.3" /><circle cx="16.4" cy="8.6" r="2.2" />
      </g>
    </svg>
  );
}

export function SirenIcon({ size = 22, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={`inline-block shrink-0 align-[-0.15em] ${className}`}>
      <path d="M5.7 18h12.6a1.7 1.7 0 0 1 0 3.4H5.7a1.7 1.7 0 0 1 0-3.4ZM6.8 18V12.6a5.2 5.2 0 0 1 10.4 0V18ZM10.3 11.2a1.1 1.1 0 0 1 1.1 1.1v2.4a1.1 1.1 0 0 1-2.2 0v-2.4a1.1 1.1 0 0 1 1.1-1.1Z" fill="currentColor" fillRule="evenodd" />
      <path d="M12 2.2v2.2M4.6 5.2l1.6 1.6M19.4 5.2l-1.6 1.6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function GearIcon({ size = 26, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="-0.7 -0.7 25.4 25.4" aria-hidden="true" className={className}>
      <path
        d="M10.03 4.66L10.26 2.15A10 10 0 0 1 13.74 2.15L13.97 4.66A7.6 7.6 0 0 1 15.8 5.42L17.74 3.81A10 10 0 0 1 20.19 6.26L18.58 8.2A7.6 7.6 0 0 1 19.34 10.03L21.85 10.26A10 10 0 0 1 21.85 13.74L19.34 13.97A7.6 7.6 0 0 1 18.58 15.8L20.19 17.74A10 10 0 0 1 17.74 20.19L15.8 18.58A7.6 7.6 0 0 1 13.97 19.34L13.74 21.85A10 10 0 0 1 10.26 21.85L10.03 19.34A7.6 7.6 0 0 1 8.2 18.58L6.26 20.19A10 10 0 0 1 3.81 17.74L5.42 15.8A7.6 7.6 0 0 1 4.66 13.97L2.15 13.74A10 10 0 0 1 2.15 10.26L4.66 10.03A7.6 7.6 0 0 1 5.42 8.2L3.81 6.26A10 10 0 0 1 6.26 3.81L8.2 5.42A7.6 7.6 0 0 1 10.03 4.66ZM15.9 12a3.9 3.9 0 1 0 -7.8 0a3.9 3.9 0 1 0 7.8 0Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
        fillRule="evenodd"
      />
    </svg>
  );
}
