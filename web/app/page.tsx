'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AuthModal from '../components/AuthModal';
import FoundingPackSection from '../components/FoundingPackSection';
import CopyrightYear from '../components/CopyrightYear';
import BrandLogo from '../components/BrandLogo';
import AnimatedLogo from '../components/AnimatedLogo';
import { trackEvent } from '../lib/analytics';
import { onAuthStateChanged } from '../lib/auth';
import { getFirebase } from '../shared/utils/firebase';
import { getEntitlements, getFoundingMemberLink, isProActive } from '../lib/entitlements';
import { takePendingBusiness } from '../lib/businessPending';
import { takePendingPackDay } from '../lib/packDayPending';
import { Tape, StickerDog, Chevron } from '../components/StickerBits';

export default function HomePage() {
  const router = useRouter();
  const [showAuth,    setShowAuth]    = useState(false);
  const [signedIn,    setSignedIn]    = useState(false);
  const [userId,      setUserId]      = useState<string | null>(null);
  const [, setAuthChecked] = useState(false);
  // Set when sign-in was opened from the $39 button, so it resumes checkout.
  const resumeFoundingCheckout = useRef(false);

  // Quick auth check — determines whether to show "Get Started" or "Open App"
  useEffect(() => {
    const { auth } = getFirebase();
    const unsub = onAuthStateChanged(auth, (user) => {
      setSignedIn(!!user);
      setUserId(user?.uid ?? null);
      setAuthChecked(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    trackEvent('landing_view');
  }, []);

  async function handleAuthSuccess() {
    const uid = getFirebase().auth.currentUser?.uid;
    if (resumeFoundingCheckout.current && uid) {
      resumeFoundingCheckout.current = false;
      const link = getFoundingMemberLink(uid);
      if (link && !isProActive(await getEntitlements(uid))) {
        // Same tab: a popup opened after an async step gets blocked.
        window.location.href = link;
        return;
      }
    }
    // A visitor who came from a shared Pack Day or a business's page goes back to it.
    const pendingPackDay = takePendingPackDay();
    const pendingBusiness = pendingPackDay ? null : takePendingBusiness();
    router.push(pendingPackDay ? `/app/pack/${pendingPackDay}` : pendingBusiness ? `/app/business/${pendingBusiness}` : '/app');
  }

  // If already signed in, CTAs go straight to /app
  function handleCTA(source: string) {
    trackEvent('cta_click', {
      source,
      signed_in: signedIn,
    });
    router.push('/app');
  }

  // The whole-life value that lands at N=1 — no other dogs required — leads,
  // and finding playmates is one part of it (it's the piece that needs local
  // density, so it can't be the whole pitch). Every line is scoped to what the
  // app actually does today.
  const features = [
    { icon: 'type', title: 'Your dog\'s Dogtype', desc: 'One of 16 playful personality types, made to share.', tint: 'bg-[#FFD9E4]', tilt: '-rotate-2' },
    { icon: 'cards', title: 'The Playroom', desc: 'A roast, a letter in their voice, a Wanted poster and more. Written by AI, and labeled that way.', tint: 'bg-[#F3E3F7]', tilt: 'rotate-1' },
    { icon: 'hourglass', title: 'Life in Dog Years', desc: 'Their life stage from typical ages, plus birthdays and Gotcha Day. No countdown.', tint: 'bg-[#FFE2AE]', tilt: '-rotate-1' },
    { icon: 'pack', title: 'Playmates who fit', desc: 'Match with compatible dogs nearby and see each owner\'s warnings first.', tint: 'bg-[#CDEFD9]', tilt: 'rotate-2' },
  ];

  // Examples of what owners can post, and labeled as samples on the page.
  const notes = [
    { title: 'Walkies', text: 'Anyone up for a 7am loop? My beagle insists.', tint: 'bg-[#CDEFD9]', tilt: '-rotate-2' },
    { title: 'Found a Dog', text: 'Brown pup with a red collar, waiting near the park gate.', tint: 'bg-[#FFD9E4]', tilt: 'rotate-1' },
    { title: 'Sitter Swap', text: 'I’ll take yours Friday if you take mine next month.', tint: 'bg-[#F3E3F7]', tilt: '-rotate-1' },
    { title: 'Pack Day', text: 'Saturday morning at the dog park. Small dogs welcome.', tint: 'bg-[#FFE2AE]', tilt: 'rotate-2' },
  ];

  const steps = [
    { n: 1, title: "Create your dog's Pupfile", desc: '3 photos, the basics, their personality and your city.' },
    { n: 2, title: 'Meet their Dogtype', desc: 'Get their card, life stage and Playroom, and share them with your dog friends.' },
    { n: 3, title: 'Join the Neighbarkhood', desc: 'Plan a walk or a Pack Day, an open group playdate at a public place.' },
  ];

  const trust = ['Adults 18+', 'Approximate location only', "Each owner's limits shown up front", 'Meet in public places'];

  return (
    <main className="min-h-screen">
      <AuthModal
        isOpen={showAuth}
        onClose={() => {
          // Dismissed: a later plain sign-in shouldn't jump to checkout. On success
          // this runs after handleAuthSuccess has already read the flag.
          resumeFoundingCheckout.current = false;
          setShowAuth(false);
        }}
        onSuccess={handleAuthSuccess}
      />

      {/* Hero: sky page, taped polaroid, one pink action */}
      <div className="mx-auto max-w-5xl lg:grid lg:grid-cols-2 lg:items-center lg:gap-10 lg:px-6 lg:pt-4">
        <div className="lg:col-span-2">
          <header className="flex h-[50px] items-center justify-end pr-2 pt-1.5">
            <button
              type="button"
              onClick={() => handleCTA('nav_sign_in')}
              className="flex h-11 min-w-[64px] items-center justify-center px-2 text-sm font-black text-brown underline decoration-2 underline-offset-[3px]"
            >
              {signedIn ? 'Open app' : 'Sign in'}
            </button>
          </header>
        </div>

        <div className="text-center lg:col-start-2 lg:row-start-2 lg:pb-6 lg:text-left">
          <div className="mx-auto max-w-[220px] lg:mx-[18px] lg:max-w-[340px]">
            <AnimatedLogo />
          </div>
          <h1 className="mx-[18px] mt-1.5 text-balance font-display text-[34px] font-normal leading-none tracking-[0.2px] text-brown lg:text-6xl lg:leading-[1.02]">
            Find a dog who plays like yours.
          </h1>
          <p className="mx-[18px] mt-2 text-[15px] font-extrabold leading-5 text-brown-mid lg:text-lg lg:leading-7">
            <span className="font-black text-brown">Playdates for your dog</span>, and neighbors who walk, watch and help find them. Friendship between dogs, not dating.
          </p>
          <div className="relative mx-[18px] mt-5 lg:max-w-md">
            {signedIn ? (
              <button
                type="button"
                onClick={() => handleCTA('hero_primary')}
                className="btn-primary flex h-14 w-full items-center justify-center gap-2.5 px-0 pb-[5px] pt-0 text-[26px] leading-none tracking-[0.3px]"
              >
                Open the app
                <Chevron />
              </button>
            ) : (
              <Link
                href="/quiz?ref=hero"
                onClick={() => trackEvent('cta_click', { source: 'hero_quiz', signed_in: false })}
                className="btn-primary flex h-14 w-full items-center justify-center gap-2.5 px-0 pb-[5px] pt-0 text-[26px] leading-none tracking-[0.3px]"
              >
                Find your dog&apos;s Dogtype
                <Chevron />
              </Link>
            )}
            {!signedIn && (
              <p className="absolute -right-1 -top-[15px] m-0 rotate-3 whitespace-nowrap rounded-md border-2 border-brown bg-paper px-[9px] pb-[3px] pt-0.5 text-[12px] font-black leading-[1.3] shadow-[0_2px_0_rgba(42,31,74,0.28)]">
                Free · 90 seconds, no signup
              </p>
            )}
          </div>

          <p className="mx-[18px] mb-4 mt-2 text-center text-[13px] font-extrabold leading-[18px] text-brown-mid lg:mb-0 lg:max-w-md">
            Dogtype is a playful read, not a score.
          </p>
          {signedIn && (
            <p className="mx-[18px] lg:max-w-md lg:text-center">
              <Link href="/quiz?ref=hero" className="inline-block py-2 text-sm font-black text-brown underline underline-offset-2">Take the 90-second quiz</Link>
            </p>
          )}
        </div>

        {/* Sample card: Kaju in a taped polaroid */}
        <div className="relative mx-auto mt-2 h-[364px] w-full max-w-[420px] motion-safe:animate-sway lg:col-start-1 lg:row-start-2 lg:mt-0 lg:h-[420px]">
          <figure
            aria-label="Sample card: Kaju"
            className="absolute left-[12%] top-7 m-0 w-[80%] rotate-2 rounded-md bg-paper px-[9px] pt-[9px] shadow-[0_0_0_1.5px_#2A1F4A,0_12px_20px_rgba(42,31,74,0.26)]"
          >
            <Tape style={{ top: -10, left: 22, width: 84, height: 24, transform: 'rotate(-5deg)' }} />
            <div className="relative h-[272px] overflow-hidden rounded-[3px] border-[1.5px] border-brown bg-[#E9E6E2] lg:h-[320px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/kaju-profile.jpg"
                alt="Kaju, a mini dachshund in a plaid coat and yellow boots, running at the camera through snow with his ears flying"
                width={640}
                height={960}
                fetchPriority="high"
                decoding="async"
                className="h-full w-full origin-[50%_42%] scale-[1.3] object-cover object-[50%_30%]"
              />
            </div>

            <div className="absolute -right-3.5 -top-7 z-[4] w-40 rotate-[4deg] overflow-hidden rounded-[9px] border-2 border-brown bg-paper text-center shadow-[0_3px_0_rgba(42,31,74,0.28)]">
              <p className="bg-brown px-0 pb-1 pt-[3px] text-xs font-black leading-[1.2] tracking-[0.3px] text-paper">Kaju&apos;s Dogtype</p>
              <p className="whitespace-nowrap px-1 pt-1 font-display text-[20px] leading-[1.05]">The Zoomie Menace</p>
              <p className="px-1.5 pb-[5px] pt-px text-[13px] font-extrabold leading-[1.2] text-brown-mid">Maximum dog.</p>
            </div>

            <p className="absolute -right-2 top-[247px] z-[3] m-0 -rotate-3 whitespace-nowrap rounded-md border-2 border-brown bg-paper px-[9px] pb-[3px] pt-0.5 text-[12px] font-black leading-[1.3] shadow-[0_2px_0_rgba(42,31,74,0.28)] lg:top-[295px]">
              Sample card
            </p>

            <figcaption className="flex h-[50px] items-center gap-[9px] pb-0.5 pl-[104px] pr-1.5">
              <span className="font-display text-[28px] leading-none tracking-[0.3px]">Kaju</span>
              <span className="-rotate-[1.5deg] whitespace-nowrap font-hand text-[22px] font-bold leading-[0.92]">
                Goofy, fearless,
                <br />
                treats-obsessed
              </span>
            </figcaption>
          </figure>

          {/* "Your dog?" small polaroid with the drawn dog */}
          <div className="absolute left-3 top-[204px] z-[5] w-[122px] -rotate-6 rounded-md bg-paper px-[7px] pt-[7px] shadow-[0_0_0_1.5px_#2A1F4A,0_8px_14px_rgba(42,31,74,0.26)] lg:top-[262px]">
            <Tape style={{ top: -8, left: 38, width: 46, height: 15, transform: 'rotate(4deg)' }} />
            <div className="flex h-24 items-center justify-center rounded-[3px] border-2 border-dashed border-brown bg-note">
              <StickerDog size={80} />
            </div>
            <p className="m-0 pb-1.5 pt-[3px] text-center">
              <span className="block font-display text-[20px] leading-[1.05]">Your dog?</span>
              <span className="block text-[12px] font-black leading-[15px]">Dogtype: ?</span>
            </p>
          </div>
        </div>
      </div>

      <FoundingPackSection
        signedInUserId={userId}
        onClaimFreeSpot={() => handleCTA('founding_free_spot')}
        onRequireAuth={() => {
          resumeFoundingCheckout.current = true;
          setShowAuth(true);
        }}
      />

      {/* Plain trust line */}
      <section aria-label="What to know" className="border-y-[2.5px] border-brown bg-paper px-5 py-3">
        <ul className="mx-auto flex max-w-4xl list-none flex-wrap justify-center gap-x-5 gap-y-1 p-0">
          {trust.map((t) => (
            <li key={t} className="flex items-center gap-2 text-[13px] font-extrabold text-brown">
              <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-brown" />
              {t}
            </li>
          ))}
        </ul>
      </section>

      {/* The Neighbarkhood: a pinboard of sample posts */}
      <section className="border-b-[2.5px] border-brown bg-kraft px-6 py-14 text-center">
        <h2 className="font-display text-4xl text-brown">The Neighbarkhood</h2>
        <p className="mt-2 font-bold text-brown">What dog owners nearby can post. These are sample posts.</p>
        <ul className="mx-auto mt-8 grid max-w-4xl list-none grid-cols-1 gap-5 p-0 min-[420px]:grid-cols-2 lg:grid-cols-4">
          {notes.map((n) => (
            <li
              key={n.title}
              className={`relative rounded-md border-2 border-brown px-3 pb-4 pt-5 shadow-[0_6px_0_rgba(42,31,74,0.18)] transition-transform motion-safe:hover:rotate-0 motion-safe:hover:scale-105 ${n.tint} ${n.tilt}`}
            >
              <span aria-hidden="true" className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-brown bg-[#FF5C8D]" />
              <h3 className="font-display text-xl text-brown">{n.title}</h3>
              <p className="mt-1 text-sm font-bold leading-snug text-brown">“{n.text}”</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Features */}
      <section className="border-b-[2.5px] border-brown bg-cream-dark px-6 py-14">
        <h2 className="text-center font-display text-4xl text-brown">Open your dog&apos;s toy box</h2>
        <p className="mx-auto mt-2 max-w-xl text-center font-bold text-brown-mid">
          Most of it works the moment you sign up, with no other dogs required.
        </p>
        <div className="mx-auto mt-9 grid max-w-5xl grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className={`card p-5 text-center transition-transform motion-safe:hover:-translate-y-1.5 motion-safe:hover:rotate-0 ${f.tilt}`}>
              <span aria-hidden="true" className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border-2 border-brown ${f.tint}`}>
                <FeatureIcon name={f.icon} />
              </span>
              <h3 className="mb-2 font-display text-xl text-brown">{f.title}</h3>
              <p className="text-sm font-semibold leading-relaxed text-brown-mid">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-xl px-6 py-14">
        <div aria-hidden="true" className="mb-4 flex justify-center gap-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <svg
              key={i}
              viewBox="0 0 40 40"
              className={`h-5 w-5 fill-brown motion-safe:animate-pawstep ${i % 2 ? 'translate-y-1 rotate-[105deg]' : '-translate-y-1 rotate-[75deg]'}`}
              style={{ animationDelay: `${i * 0.3}s` }}
            >
              <ellipse cx="20" cy="26" rx="10" ry="8" />
              <ellipse cx="7" cy="18" rx="4" ry="5" />
              <ellipse cx="15" cy="9" rx="4" ry="5.5" />
              <ellipse cx="26" cy="9" rx="4" ry="5.5" />
              <ellipse cx="34" cy="18" rx="4" ry="5" />
            </svg>
          ))}
        </div>
        <h2 className="mb-7 text-center font-display text-4xl text-brown">Three steps to a new friend</h2>
        <ol className="list-none space-y-4 p-0">
          {steps.map((s) => (
            <li key={s.n} className="flex items-center gap-4 rounded-3xl border-2 border-brown bg-paper p-4 shadow-[0_8px_0_rgba(42,31,74,0.12)]">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-brown bg-[#FF5C8D] font-display text-2xl text-brown">
                {s.n}
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-xl text-brown">{s.title}</h3>
                <p className="text-sm font-semibold leading-relaxed text-brown-mid">{s.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* CTA */}
      <section className="bg-brown py-16">
        <div className="max-w-2xl mx-auto px-6 text-center">
          <div className="mx-auto mb-6 max-w-[300px]">
            <AnimatedLogo lazy />
          </div>
          <h2 className="font-display text-4xl text-paper mb-8">
            Start with who your dog is
          </h2>
          <button
            onClick={() => handleCTA('footer_primary')}
            className="btn-primary text-lg px-10 py-4 min-h-[48px]"
          >
            {signedIn ? 'Open App →' : "Create your dog's Pupfile"}
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-paper border-t-[2.5px] border-brown py-8">
        <div className="max-w-5xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <BrandLogo height={40} />
          <div className="text-center sm:text-left">
            <p className="text-sm font-semibold text-brown-mid">
              © <CopyrightYear /> GoDoggyDate™. Made for dogs everywhere.
            </p>
            <p className="mt-1 text-xs font-semibold text-brown-mid">
              GoDoggyDate is a trademark of GoBots LLC, which operates it · <a href="https://gobotsai.com" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-brown">gobotsai.com</a>
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm font-bold text-brown-mid">
            <Link href="/excuse" className="py-2.5 hover:text-brown transition-colors">Dog Excuse Note</Link>
            <Link href="/barkle" className="py-2.5 hover:text-brown transition-colors">Barkle (daily breed puzzle)</Link>
            <Link href="/dogtype" className="py-2.5 hover:text-brown transition-colors">The 16 Dogtypes</Link>
            <Link href="/playdate-safety" className="py-2.5 hover:text-brown transition-colors">Play or Fight?</Link>
            <Link href="/dog-playdates" className="py-2.5 hover:text-brown transition-colors">Dog Playdates</Link>
            <Link href="/dog-socialization-tips" className="py-2.5 hover:text-brown transition-colors">Socialization Tips</Link>
            <Link href="/business" className="py-2.5 hover:text-brown transition-colors">For businesses</Link>
            <Link href="/support" className="py-2.5 hover:text-brown transition-colors">Support</Link>
            <Link href="/privacy" className="py-2.5 hover:text-brown transition-colors">Privacy</Link>
            <Link href="/terms" className="py-2.5 hover:text-brown transition-colors">Terms</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}

function FeatureIcon({ name }: { name: string }) {
  const p = { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: '#2A1F4A', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  switch (name) {
    case 'type':
      return (<svg {...p}><path d="M4 7h16M4 12h10M4 17h13" /></svg>);
    case 'cards':
      return (<svg {...p}><rect x="4" y="5" width="11" height="14" rx="2" /><path d="M18 8l2 9" /></svg>);
    case 'hourglass':
      return (<svg {...p}><path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" /></svg>);
    case 'pack':
      return (<svg {...p}><circle cx="8" cy="9" r="3" /><circle cx="16.5" cy="10" r="2.5" /><path d="M3 20c0-3 2.5-5 5-5s5 2 5 5M14 20c0-2 1.5-3.5 3.5-3.5S21 18 21 20" /></svg>);
    default:
      return null;
  }
}
