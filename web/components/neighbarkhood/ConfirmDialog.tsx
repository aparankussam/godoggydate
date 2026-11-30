'use client';
// web/components/neighbarkhood/ConfirmDialog.tsx
// An in-page "are you sure" over a native modal <dialog>, which traps focus.
// The first control gets focus ("Not now" unless there are choices above it);
// closing puts focus back where it was. !m-auto keeps
// it centred inside a parent's space-y.

import { useEffect, useId, useRef } from 'react';

const BUTTON = 'chip min-h-[44px] px-4';

export default function ConfirmDialog({ title, body, confirm, destructive, onConfirm, onClose, children }: {
  title: string;
  body?: string;
  /** Left out, with onConfirm, when `children` are the choices. */
  confirm?: string;
  destructive?: boolean;
  onConfirm?: () => void;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}title`}
      aria-describedby={body ? `${id}body` : undefined}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="card !m-auto w-[calc(100%-2rem)] max-w-sm space-y-3 p-5 text-brown backdrop:bg-black/40"
    >
      <h2 id={`${id}title`} className="font-display text-[22px] leading-tight">{title}</h2>
      {body && <p id={`${id}body`} className="text-[15px] font-bold text-brown-mid">{body}</p>}
      {children}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onClose}>Not now</button>
        {confirm && (
          <button
            type="button"
            className={`${BUTTON} ${destructive ? 'text-red-600' : ''}`}
            onClick={() => { onClose(); onConfirm?.(); }}
          >
            {confirm}
          </button>
        )}
      </div>
    </dialog>
  );
}
