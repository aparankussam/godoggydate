'use client';
// web/app/app/pack/new/page.tsx
// Host a Pack Day: pick a plan (or make your own), choose a spot, check the flyer, post.
// The server (createPackDay) re-validates everything; the checks here only show mistakes early.

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getFirebase } from '../../../../shared/utils/firebase';
import { onAuthStateChanged, getUserDogProfile, isProfileComplete } from '../../../../lib/auth';
import type { User, SavedDogProfile } from '../../../../lib/auth';
import { createPackDay, listHostPlaceNames, packDayErrorMessage } from '../../../../lib/packDay';
import { getHeroPhoto, resolveHeroIndex } from '../../../../lib/photos';
import { trackEvent } from '../../../../lib/analytics';
import { checkContentFields, CONTENT_FILTER_MESSAGE } from '../../../../../shared/contentFilter';
import { buildPackDayPlans, packDayScheduleProblem, relativeWhenLabel, suggestedSpots } from '../../../../../shared/packDayPlans';
import type { PackDayPlan } from '../../../../../shared/packDayPlans';
import SignInGate from '../../../../components/SignInGate';
import { PawIcon } from '../../../../components/PackDayFlyer';
import PlanPicker from '../../../../components/packHost/PlanPicker';
import HostTicket from '../../../../components/packHost/HostTicket';
import FlyerPreview from '../../../../components/packHost/FlyerPreview';
import HostBottomBar from '../../../../components/packHost/HostBottomBar';
import { EMPTY_DRAFT, draftFromPlan, patchDraft } from '../../../../components/packHost/hostDraft';
import type { HostDraft } from '../../../../components/packHost/hostDraft';

type Step = 'plans' | 'custom' | 'flyer';

/** Why the draft can't be previewed yet, in the order the host would fix it. */
function draftProblem(d: HostDraft): string | null {
  if (!d.localDate) return 'Pick a day first';
  if (!d.placeName.trim()) return 'Pick where to meet first';
  if (!d.title.trim()) return 'Add a title.';
  const schedule = packDayScheduleProblem(d.localDate, d.localTime, Date.now());
  if (schedule) return schedule;
  // Same filter the server runs in createPackDay; checked here so the host keeps their text.
  return checkContentFields([d.title, d.placeName]).ok ? null : CONTENT_FILTER_MESSAGE;
}

function HostFlow({ uid, profile }: { uid: string; profile: SavedDogProfile }) {
  const router = useRouter();
  const dogName = profile.name;
  const dogPhoto = getHeroPhoto(profile.photos, resolveHeroIndex(profile));
  const [now] = useState(() => new Date());
  const plans = useMemo<PackDayPlan[]>(() => {
    try {
      return buildPackDayPlans({ dogName, dogSize: profile.size, now });
    } catch {
      return []; // No slot found: "Make my own" still works.
    }
  }, [dogName, profile.size, now]);

  const [step, setStep] = useState<Step>('plans');
  // The screen that set the draft, so "Change" on the flyer goes back to it.
  const [origin, setOrigin] = useState<'plans' | 'custom'>('plans');
  const [planId, setPlanId] = useState<string | null>(null);
  const [draft, setDraft] = useState<HostDraft>(EMPTY_DRAFT);
  const [spots, setSpots] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('mode') === 'custom') setStep('custom');
  }, []);
  useEffect(() => {
    let active = true;
    listHostPlaceNames(uid).then((names) => { if (active) setSpots(suggestedSpots(names)); });
    return () => { active = false; };
  }, [uid]);

  const go = (next: Step) => { setError(null); setStep(next); };
  const patch = (p: Partial<HostDraft>) => { setError(null); setDraft((d) => patchDraft(d, p, dogName)); };
  const edit = (p: Partial<HostDraft>) => { setPlanId(null); patch(p); };
  const plan = plans.find((x) => x.id === planId);
  const ready = (step !== 'plans' || !!plan) && !!draft.localDate && !!draft.placeName.trim();

  function seeFlyer() {
    if (step === 'plans' && !plan) { setError('Pick a plan first'); return; }
    const problem = draftProblem(draft);
    if (problem) { setError(problem); return; }
    setOrigin(step === 'custom' ? 'custom' : 'plans');
    setAccepted(false);
    go('flyer');
  }

  async function post() {
    if (busy) return;
    if (!accepted) { setError('Tick the rules box to post'); return; }
    const problem = draftProblem(draft);
    if (problem || !draft.localDate) { setError(problem); return; }
    setBusy(true);
    setError(null);
    try {
      const eventId = await createPackDay({
        title: draft.title.trim(),
        format: draft.format,
        startsAtMs: new Date(`${draft.localDate}T${draft.localTime}`).getTime(),
        durationMinutes: draft.durationMinutes,
        localDate: draft.localDate,
        localTime: draft.localTime,
        placeName: draft.placeName.trim(),
        note: '',
        capacity: draft.capacity,
        acceptedRules: true,
      });
      trackEvent('packday_created', { format: draft.format, capacity: draft.capacity });
      router.push(`/app/pack/${eventId}?new=1`);
    } catch (err) {
      setError(packDayErrorMessage(err, "We couldn't create your Pack Day. Try again."));
      setBusy(false);
    }
  }

  const when = draft.localDate ? relativeWhenLabel(draft.localDate, draft.localTime, now) : '';
  const back = step === 'plans' ? () => router.push('/app/pack') : step === 'custom' ? () => go('plans') : () => go(origin);

  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center gap-2 px-4">
        <button
          type="button"
          onClick={back}
          aria-label={step === 'plans' ? 'Back to Pack Days' : 'Back'}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream text-xl font-black text-brown shadow-[0_3px_0_rgba(42,31,74,0.28)] focus:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2"
        >
          <span aria-hidden="true">←</span>
        </button>
        <h1 className="flex-1 font-display text-[26px] leading-none text-brown">{step === 'custom' ? 'Make my own' : 'Host a Pack Day'}</h1>
        {step !== 'custom' && <span className="text-[13px] font-black text-brown-mid">Step {step === 'plans' ? 1 : 2} of 2</span>}
      </header>

      <div className="space-y-3 px-4 pb-4 lg:mx-auto lg:max-w-2xl lg:px-8">
        {step === 'plans' && (
          <PlanPicker
            dogName={dogName} dogPhoto={dogPhoto} plans={plans} selectedId={planId} placeName={draft.placeName}
            suggestions={spots} now={now}
            onSelect={(p) => { setPlanId(p.id); setError(null); setDraft((d) => draftFromPlan(p, d.placeName, dogName)); }}
            onPlace={(placeName) => patch({ placeName })}
            onChange={() => go('custom')}
            onMakeOwn={() => { setPlanId(null); setDraft((d) => ({ ...EMPTY_DRAFT, placeName: d.placeName })); go('custom'); }}
          />
        )}
        {step === 'custom' && <HostTicket draft={draft} now={now} suggestions={spots} onPatch={edit} />}
        {step === 'flyer' && (
          <FlyerPreview
            draft={draft} dogName={dogName} dogPhoto={dogPhoto} city={profile.city ?? ''} now={now}
            accepted={accepted} onAccept={(v) => { setAccepted(v); setError(null); }}
            onChangeTitle={() => go('custom')} onChangeWhen={() => go('custom')} onChangeCount={() => go('custom')}
            onChangeWhere={() => go(origin)}
          />
        )}

        {step === 'flyer' ? (
          <HostBottomBar top={accepted ? draft.title : 'Tick the rules box to post'} bottom={accepted ? when : undefined} error={error} label="Post it" looksOff={!accepted} busy={busy} onClick={post} />
        ) : (
          <HostBottomBar
            top={step === 'plans' && !plan ? 'Pick a plan' : when || 'Pick a day'}
            bottom={draft.placeName.trim() || 'Then pick where to meet'}
            error={error} label="See flyer" looksOff={!ready} onClick={seeFlyer}
          />
        )}
      </div>
    </div>
  );
}

export default function NewPackDayPage() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<SavedDogProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);

  useEffect(() => {
    const { auth } = getFirebase();
    return onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!authUser) return;
    let active = true;
    getUserDogProfile(authUser.uid)
      .then((p) => { if (active) setProfile(p); })
      .catch(() => { if (active) setProfile(null); })
      .finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [authUser]);

  if (authLoading || (authUser && profileLoading)) {
    return (
      <div className="flex-1 flex items-center justify-center py-24">
        <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><PawIcon size={36} /></span>
      </div>
    );
  }

  if (!authUser) {
    return <SignInGate title="Sign in to host a Pack Day" />;
  }

  if (!profile || !isProfileComplete(profile)) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-8 py-24 text-center">
        <p className="font-display text-3xl text-brown">Add your dog first</p>
        <Link href="/app" className="btn-primary inline-flex min-h-[52px] items-center px-8 py-3">Go to Discover</Link>
      </div>
    );
  }

  return <HostFlow uid={authUser.uid} profile={profile} />;
}
