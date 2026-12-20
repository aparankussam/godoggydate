'use client';
// web/components/business/BusinessGate.tsx
// Waits for the sign-in session, then shows the signed-out content or gives the
// signed-in person to its children. Never asks for a dog profile.

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import BrandLogo from '../BrandLogo';
import { getFirebase } from '../../shared/utils/firebase';
import { onAuthStateChanged, signOutUser, type User } from '../../lib/auth';

/** undefined while the session isn't known yet. */
function useSessionUser(): User | null | undefined {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);
  return user;
}

export function BusinessHeader() {
  const user = useSessionUser();
  return (
    <header className="flex items-center justify-between gap-3 px-4 py-3">
      <Link href="/" aria-label="GoDoggyDate home" className="flex min-h-[44px] items-center gap-3">
        <BrandLogo height={36} />
        <span className="font-display text-lg text-brown">For business</span>
      </Link>
      {user && (
        <button type="button" onClick={() => void signOutUser()} className="btn-secondary min-h-[44px] px-4 text-sm">Sign out</button>
      )}
    </header>
  );
}

export default function BusinessGate({ signedOut, children }: { signedOut: ReactNode; children: (user: User) => ReactNode }) {
  const user = useSessionUser();
  if (user === undefined) return <p role="status" className="px-4 py-10 text-center text-[15px] font-extrabold text-brown-mid">Loading…</p>;
  return <>{user ? children(user) : signedOut}</>;
}
