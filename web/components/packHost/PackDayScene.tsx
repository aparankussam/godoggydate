// web/components/packHost/PackDayScene.tsx
// A drawn picture per Pack Day format, for when there is no photo to show.

import type { PackDayFormat } from '../../../shared/packDay';

export default function PackDayScene({ format, className = '' }: { format: PackDayFormat; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 76 76" preserveAspectRatio="xMidYMid slice" className={`block ${className}`}>
      {format === 'slow-walk' ? (
        <>
          <rect width="76" height="76" fill="#4A3F6E" />
          <circle cx="52" cy="22" r="10" fill="#FFC56B" />
          <circle cx="47" cy="18" r="9" fill="#4A3F6E" />
          <path d="M0 56 Q20 46 38 54 T76 50 V76 H0Z" fill="#2A1F4A" />
          <path d="M12 56 l8-24 8 24Z M58 54 l6-18 6 18Z" fill="#1E9E75" />
        </>
      ) : format === 'small-dog' ? (
        <>
          <rect width="76" height="76" fill="#DCEEFB" />
          <circle cx="60" cy="16" r="8" fill="#FFC56B" />
          <rect y="50" width="76" height="26" fill="#9FD7A4" />
          <path d="M4 50v-12M16 50v-12M28 50v-12M40 50v-12M52 50v-12M64 50v-12M0 42h76" stroke="#FFF9EC" strokeWidth="3" />
          <ellipse cx="38" cy="58" rx="11" ry="7" fill="#FF5C8D" />
          <circle cx="47" cy="52" r="5" fill="#FF5C8D" />
        </>
      ) : (
        <>
          <rect width="76" height="76" fill="#8FC9F2" />
          <circle cx="16" cy="16" r="8" fill="#FFC56B" />
          <path d="M0 52 Q38 36 76 52 V76 H0Z" fill="#9FD7A4" />
          <path d="M-4 66 Q38 44 80 62" stroke="#FFF9EC" strokeWidth="6" fill="none" />
          <path d="M56 50 l7-22 7 22Z" fill="#1E9E75" />
        </>
      )}
    </svg>
  );
}
