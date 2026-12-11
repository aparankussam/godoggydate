'use client';
// web/components/AppLink.tsx
// The header link on public pages: "Sign up free" for visitors, "Open app" for
// signed-in members, so a member never looks logged out on Barkle, Quiz or Excuse.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { onAuthStateChanged } from '../lib/auth';
import { getFirebase } from '../shared/utils/firebase';

interface Props {
  className?: string;
  signedOutLabel?: string;
}

export default function AppLink({ className = '', signedOutLabel = 'Sign up free' }: Props) {
  // null until Firebase has restored the session, so neither label flashes wrongly.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => onAuthStateChanged(getFirebase().auth, (user) => setSignedIn(!!user)), []);

  return (
    <Link href="/app" className={className} aria-busy={signedIn === null}>
      <span className={signedIn === null ? 'invisible' : undefined}>{signedIn ? 'Open app' : signedOutLabel}</span>
    </Link>
  );
}
