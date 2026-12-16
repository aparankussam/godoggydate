// web/components/neighbarkhood/CardParts.tsx
// The pieces every bark, reply and howl card is built from: the dog's photo, the
// colored tag, the icon buttons under the message and "⋯".
// Mirrors mobile/components/neighbarkhood/CardParts.tsx.

import Link from 'next/link';
import { TAG_COLORS, type TagTone } from '../../../shared/postCards';
import { Icon, type IconName } from '../icons';

/** Bark, reply and howl text: regular weight, so it stands apart from the bold name. */
export const MESSAGE = 'break-words text-[15px] font-normal leading-[1.45] text-brown';

const ACTION = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full px-2 text-[14px] font-black disabled:opacity-60';

export function ago(ms: number): string {
  const mins = Math.round((Date.now() - ms) / 60000);
  if (mins < 1) return 'just now'; // a new post said "1m ago" the moment it went up
  if (mins < 60) return `${mins}m ago`;
  return mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
}

export function Avatar({ src, name, size }: { src?: string; name: string; size: 40 | 28 }) {
  const box = `${size === 40 ? 'h-10 w-10' : 'h-7 w-7'} flex-none rounded-full border-2 border-white ring-2 ring-primary`;
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={`Photo of ${name}`} className={`${box} object-cover`} />
  ) : (
    <span className={`${box} flex items-center justify-center bg-cream-dark text-brown`}>
      <Icon name="paw" size={size === 40 ? 20 : 14} />
    </span>
  );
}

export function Tag({ tone, label, icon }: { tone: TagTone | 'green'; label: string; icon?: IconName }) {
  const { bg, text } = TAG_COLORS[tone];
  return (
    <span className="inline-flex flex-none items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-black" style={{ backgroundColor: bg, color: text }}>
      {icon && <Icon name={icon} size={13} />}
      {label}
    </span>
  );
}

export function IconAction({ icon, label, count, pressed, expanded, disabled, href, onClick, duplicate }: {
  icon: IconName; label: string; count?: number | null; pressed?: boolean; expanded?: boolean; disabled?: boolean;
  /** Makes it a link instead of a button. */
  href?: string; onClick?: () => void;
  /** A labeled button on the card does the same thing: keep this one to pointer users so screen readers hear it once. */
  duplicate?: boolean;
}) {
  const shared = {
    'aria-label': count ? `${label}, ${count}` : label, title: label, className: `${ACTION} ${pressed ? 'text-rose' : 'text-brown'}`,
    ...(duplicate ? { 'aria-hidden': true, tabIndex: -1 } : {}),
  };
  const body = (
    <>
      <Icon name={icon} size={22} />
      {!!count && <span aria-hidden="true">{count}</span>}
    </>
  );
  return href ? <Link href={href} {...shared}>{body}</Link> : (
    <button type="button" aria-pressed={pressed} aria-expanded={expanded} disabled={disabled} onClick={onClick} {...shared}>{body}</button>
  );
}

/** "⋯", pushed to the end of its row. */
export function MoreButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-haspopup="dialog" aria-label={label} title="More options" onClick={onClick} className={`${ACTION} ml-auto text-brown`}>
      <Icon name="dots-horizontal" size={22} />
    </button>
  );
}
