'use client';
// web/app/app/fun/page.tsx
// "Just for fun" — the hub for the shareable toy cards built entirely from a
// dog's own profile. Every toy opens its own page (app/app/fun/*) instead of
// expanding in place here, same as the iPhone Playroom.
//
// Mirrors the auth/profile-load scaffolding of the other /app/* pages; the nav
// shell comes from app/app/layout.tsx (AppLayoutShell).

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getFirebase } from '../../../shared/utils/firebase';
import { onAuthStateChanged, getUserDogProfile } from '../../../lib/auth';
import type { User, SavedDogProfile } from '../../../lib/auth';
import { trackEvent } from '../../../lib/analytics';
import SignInGate from '../../../components/SignInGate';
import { DIPTYCH_MIN_PHOTOS } from '../../../components/DiptychSection';
import ZoomieCard from '../../../components/playroom/ZoomieCard';
import ToyBox from '../../../components/playroom/ToyBox';
import { usePlayroomGlimpses } from '../../../lib/playroomGlimpses';
import { getHeroPhoto, getRenderablePhotos, resolveHeroIndex } from '../../../lib/photos';
import { Icon } from '../../../components/icons';
import TodayCard from '../../../components/playroom/TodayCard';
import { useCharms } from '../../../lib/charms';
import { CHARM_LIST, pickOfDay, type CharmInfo } from '../../../../shared/charms';

// Every toy opens its own page now. Trading card is the one exception: it IS
// the Pupfile's share sheet, so it opens that instead of a near-duplicate page.
const CHARM_PAGES: Record<string, string> = {
  barkle: '/barkle',
  snoot: '/app/fun/snoot',
  'sticker-studio': '/app/fun/sticker-studio',
  card: '/app/profile?share=1',
  excuse: '/excuse',
  roast: '/app/fun/roast',
  texts: '/app/fun/texts',
  quiz: '/app/fun/quiz',
  apology: '/app/fun/apology',
  review: '/app/fun/review',
  plaque: '/app/fun/plaque',
  lifestage: '/app/fun/lifestage',
  letter: '/app/fun/letter',
  wanted: '/app/fun/wanted',
  adventures: '/app/fun/adventures',
};

export default function FunPage() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [savedProfile, setSavedProfile] = useState<SavedDogProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const router = useRouter();
  const { earned, earn } = useCharms(authUser?.uid);
  const g = usePlayroomGlimpses(authUser?.uid, savedProfile);

  // ── Auth observer ───────────────────────────────────────────────────────────
  useEffect(() => {
    const { auth } = getFirebase();
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  // ── Load the dog profile once the user is known ─────────────────────────────
  useEffect(() => {
    if (!authUser) return;
    let active = true;
    setProfileLoading(true);
    getUserDogProfile(authUser.uid)
      .then((p) => { if (active) setSavedProfile(p); })
      .catch(() => { if (active) setSavedProfile(null); })
      .finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [authUser]);

  useEffect(() => { trackEvent('fun_hub_open', {}); }, []);

  // ── Auth loading ────────────────────────────────────────────────────────────
  if (authLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-24">
        <Icon name="paw" size={40} className="animate-spin text-brown" />
      </div>
    );
  }

  // ── Not signed in ───────────────────────────────────────────────────────────
  if (!authUser) {
    return (
      <SignInGate emoji="🤠" title="Sign in to make your dog&apos;s fun cards" />
    );
  }

  const name = savedProfile?.name?.trim() || 'your dog';
  const photo = savedProfile ? getHeroPhoto(savedProfile.photos, resolveHeroIndex(savedProfile)) : null;
  // eslint-disable-next-line @next/next/no-img-element
  const thumb = photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : undefined;
  const track = (feature: string) => () => {
    trackEvent('playroom_card_open', { feature });
    earn(feature);
  };
  const pickCharm = (charm: CharmInfo) => {
    trackEvent('playroom_card_open', { feature: charm.id, via: 'today' });
    earn(charm.id);
    router.push(CHARM_PAGES[charm.id] ?? `/app/fun/${charm.id}`);
  };
  const streakLine =
    g.streak.current > 0
      ? `${g.streak.current}-day streak${g.streak.best > g.streak.current ? ` · best ${g.streak.best}` : ''}`
      : g.streak.yesterdaySolved === false
        ? 'Yesterday got away from you. Start a new streak today.'
        : 'Guess the dog in six tries';
  const stamp = g.stampTotal > 0 ? `${g.stamped} of ${g.stampTotal} stamped` : 'A bucket list of real-world quests';
  const photoCount = savedProfile ? getRenderablePhotos(savedProfile.photos).length : 0;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 bg-sky/95 backdrop-blur px-5 h-14 flex items-center">
        <h1 className="font-display text-[26px] leading-none text-brown">Playroom</h1>
      </header>

      <div className="mx-auto max-w-2xl space-y-5 p-4 lg:px-8 lg:py-8">
        {profileLoading && !savedProfile && (
          <div className="flex items-center justify-center py-16">
            <Icon name="paw" size={32} className="animate-spin text-brown" />
          </div>
        )}

        {/* No dog yet — send them to build one first. */}
        {!profileLoading && !savedProfile && (
          <div className="rounded-2xl border-2 border-brown bg-cream p-6 text-center">
            <Icon name="dog" size={40} className="text-brown" />
            <p className="mt-3 font-display text-xl text-brown">Add your dog first</p>
            <p className="mt-1 text-sm text-brown-mid leading-relaxed">
              Set up your dog&apos;s Pupfile first. The Playroom is built from it.
            </p>
            <Link href="/app/profile" className="btn-primary inline-block mt-4 px-6 py-2.5">Go to Pupfile</Link>
          </div>
        )}

        {savedProfile && (
          <>
            <TodayCard
              dogName={name}
              photo={photo}
              streakLine={streakLine}
              onPlayBarkle={() => { trackEvent('fun_hub_click', { source: 'playroom', target: 'barkle' }); earn('barkle'); }}
              pick={pickOfDay(CHARM_LIST, earned, ['barkle'])}
              onTryPick={pickCharm}
              onPlayAgain={() => {
                const tried = CHARM_LIST.filter((c) => c.id !== 'barkle' && earned.includes(c.id));
                if (tried.length > 0) pickCharm(tried[Math.floor(Math.random() * tried.length)]);
              }}
              earned={earned}
            />

            {/* Zoomies: everything you play. Treat Lab: keepsakes you make and
                share. Adventures: real-world quests. Every tile opens its own
                page, same as the iPhone Playroom. */}
            <ToyBox title="Zoomies" icon="tennis-ball" tint="bg-gold-light" layout="grid">
              <ZoomieCard
                label="Snoot Boop"
                glyph="gesture-tap"
                glimpse={g.boops > 0 ? `${g.boops} boops${g.nextStickerAt ? ` · next sticker at ${g.nextStickerAt}` : ''}` : `Boop ${name}'s snoot to earn stickers`}
                isNew={!earned.includes('snoot')}
                href="/app/fun/snoot"
                onClick={track('snoot')}
              />
              <ZoomieCard label={`Roast ${name}`} glyph="fire" glimpse="A kind-hearted roast from their real profile" isNew={!earned.includes('roast')} href="/app/fun/roast" onClick={track('roast')} />
              <ZoomieCard label={`Texts from ${name}`} glyph="message-text" glimpse="A thread of texts to you, in their voice" isNew={!earned.includes('texts')} href="/app/fun/texts" onClick={track('texts')} />
              <ZoomieCard label="Dog quiz" glyph="help-circle" glimpse="Pass the phone: how well do friends know them?" isNew={!earned.includes('quiz')} href="/app/fun/quiz" onClick={track('quiz')} />
              <ZoomieCard label="Notes-App Apology" glyph="note-text" glimpse={`The apology ${name} would type`} isNew={!earned.includes('apology')} href="/app/fun/apology" onClick={track('apology')} />
              <ZoomieCard label="My Human Review" glyph="star" glimpse={`${name} reviews you`} isNew={!earned.includes('review')} href="/app/fun/review" onClick={track('review')} />
              <ZoomieCard label="Excuse Note" glyph="note-edit" glimpse="A “my dog ate it” note, made to share" isNew={!earned.includes('excuse')} href="/excuse" onClick={track('excuse')} />
            </ToyBox>

            <ToyBox title="Treat Lab" icon="bone" tint="bg-kraft" layout="grid">
              <ZoomieCard label="Wanted Poster" glyph="card-account-details-star" thumb={thumb} glimpse={`Make ${name} a wanted poster`} isNew={!earned.includes('wanted')} href="/app/fun/wanted" onClick={track('wanted')} />
              <ZoomieCard label="Trading card" glyph="card-account-details-star" thumb={thumb} glimpse={`Share ${name}’s card and public page`} isNew={!earned.includes('card')} href="/app/profile?share=1" onClick={track('card')} />
              <ZoomieCard label="Employee of the Month" glyph="medal" glimpse="A plaque for the office dog" isNew={!earned.includes('plaque')} href="/app/fun/plaque" onClick={track('plaque')} />
              <ZoomieCard label="Life stage" glyph="cake-variant" glimpse={`Where ${name} is in life, and what this stage needs`} isNew={!earned.includes('lifestage')} href="/app/fun/lifestage" onClick={track('lifestage')} />
              <ZoomieCard
                label="Sticker Studio"
                glyph="sticker-emoji"
                glimpse={g.stickers > 0 ? `${g.stickers} sticker${g.stickers === 1 ? '' : 's'} earned` : 'Earn stickers by booping, then stick them on photos'}
                isNew={!earned.includes('sticker-studio')}
                href="/app/fun/sticker-studio"
                onClick={track('sticker-studio')}
              />
              <ZoomieCard label={`A letter from ${name}`} glyph="email" glimpse={g.letterLine} isNew={!earned.includes('letter')} href="/app/fun/letter" onClick={track('letter')} />
              {photoCount >= DIPTYCH_MIN_PHOTOS && (
                <ZoomieCard label="National Dog Day" glyph="image-multiple" glimpse="Then and now, side by side" href="/app/fun/dogday" onClick={track('dogday')} />
              )}
            </ToyBox>

            <ToyBox title="Adventures" icon="map" tint="bg-note" layout="grid">
              <ZoomieCard label="Adventure Passport" glyph="map-marker-path" glimpse={stamp} isNew={!earned.includes('adventures')} href="/app/fun/adventures" onClick={track('adventures')} />
            </ToyBox>
          </>
        )}
      </div>
    </div>
  );
}
