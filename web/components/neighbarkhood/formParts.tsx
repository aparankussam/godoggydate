'use client';
// web/components/neighbarkhood/formParts.tsx
// What the Neighbarkhood post forms share.

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';

export const INPUT = 'w-full rounded-xl border-2 border-brown bg-cream px-3 py-2 text-[16px] font-bold text-brown';

export const LABEL = 'block text-[14px] font-black text-brown';

/** A form's heading. The button that opened the form is gone, so focus (and the view) move here. */
export function FormTitle({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus(); }, [children]);
  return (
    <h2 ref={ref} tabIndex={-1} className="scroll-mt-4 font-display text-[20px] leading-none text-brown outline-none">{children}</h2>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="rounded-xl border-2 border-brown bg-cream px-3 py-2 text-[15px] font-black text-brown">{children}</p>;
}

/** One choice from chips: a radio group, one tab stop, arrow keys move and pick. */
export function RadioChips<T extends string>({ label, options, value, onChange, sideways }: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string; icon?: ReactNode }>;
  value: T | null;
  onChange: (value: T) => void;
  /** One row that scrolls, for long lists. */
  sideways?: boolean;
}) {
  const tabStop = Math.max(0, options.findIndex((o) => o.value === value));

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const chips = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    const next = (chips.indexOf(event.target as HTMLButtonElement) + step + options.length) % options.length;
    onChange(options[next].value);
    chips[next].focus();
  }

  return (
    <div
      role="radiogroup" aria-label={label} onKeyDown={onKeyDown}
      className={`flex gap-1.5 ${sideways ? 'overflow-x-auto p-1' : 'flex-wrap'}`}
    >
      {options.map((o, i) => (
        <button
          key={o.value} type="button" role="radio" aria-checked={value === o.value} tabIndex={i === tabStop ? 0 : -1}
          onClick={() => onChange(o.value)}
          className={`chip min-h-[44px] flex-none ${value === o.value ? 'chip-active' : ''}`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
