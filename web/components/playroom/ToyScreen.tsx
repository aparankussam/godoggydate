'use client';
// web/components/playroom/ToyScreen.tsx
// Shared shell for a Playroom toy that opens its own page instead of
// expanding in place: a back link, the usual auth/profile load, and the toy
// once a profile exists. Every page under app/app/fun/* is a thin wrapper
// around this. Mirrors mobile/components/playroom/ToyScreen.tsx.

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { getFirebase } from '../../shared/utils/firebase';
import { onAuthStateChanged, getUserDogProfile } from '../../lib/auth';
import type { User, SavedDogProfile } from '../../lib/auth';
import SignInGate from '../SignInGate';
import { Icon } from '../icons';

export default function ToyScreen({
  title,
  children,
}: {
  title: string;
  children: (profile: SavedDogProfile, uid: string) => ReactNode;
}) {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<SavedDogProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    const { auth } = getFirebase();
    return onAuthStateChanged(auth, (user) => { setAuthUser(user); setAuthLoading(false); });
  }, []);

  useEffect(() => {
    if (!authUser) return;
    let active = true;
    setProfileLoading(true);
    getUserDogProfile(authUser.uid)
      .then((p) => { if (active) setProfile(p); })
      .catch(() => { if (active) setProfile(null); })
      .finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [authUser]);

  const header = (
    <header className="sticky top-0 z-40 bg-sky/95 backdrop-blur px-5 h-14 flex items-center justify-between">
      <Link href="/app/fun" className="text-sm font-bold text-brown hover:opacity-80 py-3 pr-4 -my-3 -mr-4">‹ Playroom</Link>
      <span className="font-display text-xl text-brown">{title}</span>
      <span className="w-16" aria-hidden="true" />
    </header>
  );

  if (authLoading || (authUser && profileLoading && !profile)) {
    return (
      <div className="min-h-screen">
        {header}
        <div className="flex items-center justify-center py-24">
          <Icon name="paw" size={36} className="animate-spin text-brown" />
        </div>
      </div>
    );
  }

  if (!authUser) return <SignInGate title={`Sign in for ${title}`} />;

  if (!profile) {
    return (
      <div className="min-h-screen">
        {header}
        <div className="p-6 text-center">
          <p className="font-display text-xl text-brown">Add your dog first</p>
          <p className="mt-1 text-sm text-brown-mid">The Playroom is built from your dog&apos;s Pupfile.</p>
          <Link href="/app/profile" className="btn-primary inline-block mt-4 px-6 py-2.5">Go to Pupfile</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {header}
      <div className="p-4 lg:max-w-lg lg:mx-auto lg:px-8 lg:py-8 space-y-5">
        {children(profile, authUser.uid)}
      </div>
    </div>
  );
}
