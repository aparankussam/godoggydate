// web/components/packHost/HostBottomBar.tsx
// The pinned bar under every host step: a two-line summary (or an error) and the main button.

interface Props {
  top: string;
  bottom?: string;
  error?: string | null;
  label: string;
  onClick: () => void;
  /** Looks switched off but still answers a tap, so the host learns what is missing. */
  looksOff?: boolean;
  busy?: boolean;
}

export default function HostBottomBar({ top, bottom, error, label, onClick, looksOff, busy }: Props) {
  return (
    // Sits above the phone tab bar; the desktop rail leaves the bottom free.
    <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 -mx-4 mt-4 flex items-center gap-3 border-t-2 border-brown bg-cream px-4 py-3 lg:bottom-0 lg:mx-0 lg:rounded-2xl lg:border-2">
      <div className="min-w-0 flex-1">
        {error ? (
          <p role="alert" className="text-[14px] font-black leading-snug text-red-700">{error}</p>
        ) : (
          <>
            <p className="truncate text-[14px] font-black text-brown">{top}</p>
            {bottom && <p className="truncate text-[12px] font-extrabold text-brown-mid">{bottom}</p>}
          </>
        )}
      </div>
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        aria-disabled={looksOff || busy || undefined}
        className={`min-h-[52px] flex-none rounded-2xl border-2 border-brown px-5 font-display text-[22px] text-brown focus:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2 ${
          looksOff || busy ? 'bg-cream-dark opacity-70' : 'bg-primary shadow-[0_4px_0_rgba(42,31,74,0.35)]'
        }`}
      >
        {busy ? 'Posting…' : label}
      </button>
    </div>
  );
}
