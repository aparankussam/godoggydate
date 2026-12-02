'use client';
// web/components/neighbarkhood/ActionMenu.tsx
// A card's "⋯" menu over a native modal <dialog>, which traps focus. Escape and a
// backdrop click close it, and focus goes back to where it was.
// Mirrors mobile/components/neighbarkhood/ActionSheet.tsx.

import { useEffect, useId, useRef } from 'react';
import { Icon, type IconName } from '../icons';

export interface ActionItem {
  key: string;
  label: string;
  icon: IconName;
  danger?: boolean;
  onPress: () => void;
}

interface Props { title: string; items: ActionItem[]; onClose: () => void }

export default function ActionMenu({ open, ...props }: Props & { open: boolean }) {
  return open ? <Menu {...props} /> : null;
}

function Menu({ title, items, onClose }: Props) {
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
      className="card !m-auto w-[calc(100%-2rem)] max-w-sm p-0 text-brown backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-2 p-5">
        <h2 id={`${id}title`} className="break-words font-display text-[22px] leading-tight">{title}</h2>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`chip min-h-[44px] justify-start gap-2 px-4 text-left ${item.danger ? 'text-red-600' : ''}`}
            // Closed first, so what the action opens remembers the ⋯ button for focus.
            onClick={() => { onClose(); item.onPress(); }}
          >
            <Icon name={item.icon} />
            <span className="min-w-0 break-words">{item.label}</span>
          </button>
        ))}
        <button type="button" className="chip min-h-[44px] justify-center px-4" onClick={onClose}>Cancel</button>
      </div>
    </dialog>
  );
}
