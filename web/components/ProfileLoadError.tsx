// web/components/ProfileLoadError.tsx
// Shown instead of the page when the profile can't be read, so nobody is asked to set one up again.

export default function ProfileLoadError() {
  return (
    <div role="alert" className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-8 text-center text-brown">
      <p className="font-display text-2xl">We couldn&apos;t load your dog&apos;s profile</p>
      <p className="max-w-xs text-sm font-extrabold text-brown-mid">Check your connection and try again.</p>
      <button type="button" onClick={() => window.location.reload()} className="btn-primary min-h-[52px] px-8 py-3">
        Try again
      </button>
    </div>
  );
}
