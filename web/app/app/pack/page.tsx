'use client';
// web/app/app/pack/page.tsx
// Pack Days — open group playdates at a public place. A swipe deck needs a
// crowd; one meetup needs about six dogs, so this is how a small community
// gets its first real playdates. The nav shell comes from app/app/layout.tsx.

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getFirebase } from '../../../shared/utils/firebase';
import { onAuthStateChanged, getUserDogProfile, isProfileComplete } from '../../../lib/auth';
import type { User, SavedDogProfile } from '../../../lib/auth';
import { listUpcomingPackDays } from '../../../lib/packDay';
import { listPackGroups } from '../../../lib/packGroup';
import { listedPackGroups, packGroupScheduleLabel } from '../../../../shared/packGroup';
import type { PackGroup } from '../../../../shared/packGroup';
import { getBlockedUserIds } from '../../../lib/blocks';
import { trackEvent } from '../../../lib/analytics';
import { loadNewActivityCount, onTabVisible } from '../../../lib/cityFeed';
import PackDayCard from '../../../components/PackDayCard';
import FrontScreen from '../../../components/neighbarkhood/FrontScreen';
import Composer from '../../../components/neighbarkhood/Composer';
import { useNewCount } from '../../../components/neighbarkhood/MyBarksButton';
import SpotsView from '../../../components/neighbarkhood/SpotsView';
import type { PackDay } from '../../../../shared/packDay';
import { GRID_ORDER } from '../../../../shared/cityFeed';
import type { FeedFilter, PostTemplate } from '../../../../shared/cityFeed';
import { PawIcon, TreeIcon } from '../../../components/PackDayFlyer';
import SignInGate from '../../../components/SignInGate';
import LostDogButton from '../../../components/LostDogButton';
import { Icon, type IconName } from '../../../components/icons';
import { HostCard, PinnedRow } from '../../../components/packHost/PackHostCard';
import { FilterChips, NoMatches } from '../../../components/packHost/PackFilters';
import JoinSheet from '../../../components/discover/JoinSheet';
import { matchesPackFilter } from '../../../../shared/packHostView';
import type { PackFilter } from '../../../../shared/packHostView';

type View = 'days' | 'feed' | 'spots';

// Same three views, labels and blurbs as the iPhone Pack tab.
const VIEWS: { id: View; label: string; blurb: string }[] = [
  { id: 'days', label: 'Pack Days', blurb: 'Open group playdates at a public place. Show up with your dog, meet the neighbors, and find the dogs yours actually clicks with. Free to join.' },
  { id: 'feed', label: 'Neighbarkhood', blurb: '' }, // its posts speak for themselves
  { id: 'spots', label: 'Sniff Spots', blurb: '' },
];

// Why hosting is worth the one tap — under the empty "Host the first one" card.
const HOST_BENEFITS: { icon: IconName; text: string }[] = [
  { icon: 'check', text: 'Free to host' },
  { icon: 'calendar', text: 'Pick a park and a time' },
  { icon: 'bell', text: 'We tell nearby dog owners for you' },
];

// Behind the "How hosting works" disclosure in the empty-state card.
const HOST_STEPS: { icon: IconName; text: string }[] = [
  { icon: 'calendar', text: 'Pick a place and a time — your usual park, any morning.' },
  { icon: 'bell', text: 'We notify dog owners nearby when you post it.' },
  { icon: 'heart', text: 'Show up, meet dogs, and maybe find your next match.' },
];

export default function PackDaysPage() {
  // useSearchParams needs a boundary for the static build.
  return <Suspense><PackTab /></Suspense>;
}

function PackTab() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<SavedDogProfile | null | undefined>(undefined); // undefined while loading
  // The Neighbarkhood post form: shut, asking what kind of post, or on one kind.
  const [barking, setBarking] = useState<PostTemplate | 'choose' | null>(null);
  const [events, setEvents] = useState<PackDay[] | null>(null);
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [groups, setGroups] = useState<{ mine: PackGroup[]; discover: PackGroup[] }>({ mine: [], discover: [] });
  const [error, setError] = useState<string | null>(null);
  const [showHostSteps, setShowHostSteps] = useState(false);
  const [packFilter, setPackFilter] = useState<PackFilter | null>(null);
  const [joining, setJoining] = useState<PackDay | null>(null);

  // The tab lives in ?view=, so a refresh, a shared link or a link on this page lands on it.
  const params = useSearchParams();
  const asked = params.get('view');
  const view: View = asked === 'feed' || asked === 'spots' ? asked : 'days';
  const filter: FeedFilter = GRID_ORDER.find((f) => f === params.get('filter')) ?? 'all';
  useEffect(() => setBarking(null), [view]);
  // Coming back to the Neighbarkhood keeps the filter you left.
  const lastFilter = useRef<FeedFilter>(filter);
  if (view === 'feed') lastFilter.current = filter;
  const pickView = (v: View) => window.history.replaceState(
    null, '', v === 'days' ? '/app/pack' : v === 'feed' ? `/app/pack?view=feed&filter=${lastFilter.current}` : `/app/pack?view=${v}`,
  );
  const pickFilter = (f: FeedFilter) => window.history.replaceState(null, '', `/app/pack?view=feed&filter=${f}`);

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
    trackEvent('packday_list_open', {});
    // Set on its own too, so Neighbarkhood doesn't wait on (or fail with) Pack Days.
    const dogProfile = getUserDogProfile(authUser.uid).catch(() => null);
    void dogProfile.then((dog) => { if (active) setProfile(dog); });
    Promise.all([
      listUpcomingPackDays(),
      getBlockedUserIds(authUser.uid),
      // Groups are a bonus on this screen: if they can't load, the list still shows.
      listPackGroups(authUser.uid).catch(() => ({ mine: [], discover: [] })),
      // Value unused: events must not show before the profile that groups them.
      dogProfile,
    ])
      .then(([list, blockedIds, loadedGroups]) => {
        if (!active) return;
        setEvents(list);
        setBlocked(blockedIds);
        setGroups(loadedGroups);
      })
      .catch(() => {
        if (active) setError("We couldn't load Pack Days. Check your connection and try again.");
      });
    return () => { active = false; };
  }, [authUser]);

  // The one-line link to the Neighbarkhood; read again on return, so it goes once a category is opened.
  const [newCount, setNewCount] = useState(0);
  const newCity = profile?.city?.trim();
  useEffect(() => {
    if (!authUser || !newCity || view !== 'days') return undefined;
    let active = true;
    const load = () => void getBlockedUserIds(authUser.uid)
      .then((ids) => loadNewActivityCount(newCity, authUser.uid, ids))
      .catch(() => 0)
      .then((n) => { if (active) setNewCount(n); });
    load();
    const stop = onTabVisible(load);
    return () => { active = false; stop(); };
  }, [authUser, newCity, view]);

  const { mine, nearby, elsewhere, pinned, shown } = useMemo(() => {
    const uid = authUser?.uid ?? '';
    const visible = (events ?? []).filter((e) => !blocked.has(e.hostUid));
    const city = profile?.city?.trim().toLowerCase();
    const isMine = (e: PackDay) => e.hostUid === uid || e.attendeeUids.includes(uid);
    const now = new Date();
    const keep = (e: PackDay) => !packFilter || matchesPackFilter(e, packFilter, now);
    const nearby = visible.filter((e) => !isMine(e) && (!city || e.city.trim().toLowerCase() === city));
    const mine = visible.filter(isMine);
    // Already sorted soonest first, so the first hosted one is the next one.
    const pinned = mine.find((e) => e.hostUid === uid) ?? null;
    return {
      // The pinned row already shows it; don't list it again under Yours.
      mine: mine.filter((e) => e !== pinned),
      nearby,
      elsewhere: visible.filter((e) => !isMine(e) && city && e.city.trim().toLowerCase() !== city),
      pinned,
      shown: nearby.filter(keep),
    };
  }, [events, blocked, authUser, profile, packFilter]);

  // The number on My Barks. Read only while the Neighbarkhood tab can show it.
  const barks = useNewCount(view === 'feed' && newCity ? authUser?.uid : undefined);

  if (authLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-24">
        <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><PawIcon size={36} /></span>
      </div>
    );
  }

  if (!authUser) {
    return (
      <SignInGate emoji="🌳" title={view === 'spots' ? 'Sign in to see Sniff Spots' : view === 'feed' ? 'Sign in to see your neighbors' : 'Sign in to find a Pack Day'} />
    );
  }

  const canHost = isProfileComplete(profile);
  const city = profile?.city?.trim().toLowerCase();
  const current = VIEWS.find((v) => v.id === view) ?? VIEWS[0];
  const listedGroups = listedPackGroups(groups, blocked, city);

  const myCity = profile?.city?.trim() || undefined;
  const dogName = profile?.name?.trim() || 'Your dog';

  return (
    <div className="flex min-h-screen flex-col">
      <header className="px-4 h-14 flex items-center gap-2">
        <h1 className="flex min-w-0 flex-1 items-center gap-2.5 font-display text-[26px] leading-none text-brown">
          {current.label}
        </h1>
      </header>

      <div className="w-full flex-1 p-4 lg:max-w-2xl lg:mx-auto lg:px-8 lg:py-8 space-y-6">
        {view === 'days' && <p className="text-[15px] font-extrabold text-brown leading-snug">{current.blurb}</p>}

        {/* One bordered track holding both, so it reads as "pick one of
            these" rather than separate buttons. */}
        <div role="tablist" aria-label="Pack sections" className="flex w-full max-w-md gap-0.5 rounded-full border-2 border-brown bg-cream p-1">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={view === v.id}
              data-tour-target={`pack-${v.id}`}
              onClick={() => pickView(v.id)}
              className={`min-h-[44px] min-w-0 flex-auto break-words rounded-full px-1 text-[13px] font-black leading-tight transition-colors sm:text-[14px] ${view === v.id ? 'bg-brown text-cream' : 'text-brown'}`}
            >
              {v.label}
            </button>
          ))}
        </div>

        {view === 'days' && canHost && <HostCard />}
        {view === 'days' && pinned && <PinnedRow event={pinned} now={new Date()} />}

        {view !== 'days' && profile === undefined && <p role="status" className="py-6 text-center text-[15px] font-extrabold text-brown-mid">Loading…</p>}

        {view === 'spots' && profile !== undefined && (
          <SpotsView
            uid={authUser.uid} city={profile?.city?.trim() || undefined} state={profile?.state?.trim() || undefined}
            lat={profile?.lat} lng={profile?.lng}
          />
        )}

        {view === 'feed' && profile !== undefined && (
          <>
            {/* Never behind a finished profile or a city. */}
            {!profile?.memorialSince && <LostDogButton uid={authUser.uid} dogName={dogName} />}
            {barking && myCity
              // Closing the form remounts the front screen, which reloads its counts.
              ? (
                <Composer
                  uid={authUser.uid} city={myCity} template={barking === 'choose' ? undefined : barking}
                  onPosted={() => { setBarking(null); pickFilter('mine'); }} onCancel={() => setBarking(null)}
                />
              )
              : (
                <FrontScreen
                  uid={authUser.uid} city={myCity} barks={barks} filter={filter} onFilter={pickFilter}
                  onPost={canHost ? setBarking : undefined}
                  siren={profile?.memorialSince ? undefined : <LostDogButton uid={authUser.uid} dogName={dogName} compact round />}
                />
              )}
          </>
        )}

        {view === 'days' && !canHost && events && (
          <div className="card p-5 text-center">
            <p className="font-display text-2xl text-brown">Add your dog to join in</p>
            <p className="mt-1 text-[15px] font-extrabold text-brown-mid">Finish your dog&apos;s Pupfile to RSVP or host a Pack Day.</p>
            <Link href="/app" className="btn-primary inline-flex min-h-[52px] items-center mt-3 px-6 py-2.5">Set up my dog</Link>
          </div>
        )}

        {view === 'days' && error && <p role="alert" className="rounded-xl border-2 border-brown bg-cream px-4 py-3 text-[15px] font-black text-brown">{error}</p>}

        {view === 'days' && !events && !error && (
          <div className="flex items-center justify-center py-16">
            <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><PawIcon size={32} /></span>
          </div>
        )}

        {view === 'days' && mine.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-[22px] leading-none text-brown">Yours</h2>
            {mine.map((e) => (
              <PackDayCard key={e.id} event={e} badge={e.hostUid === authUser.uid ? 'hosting' : 'going'} />
            ))}
          </section>
        )}

        {view === 'days' && events && (
          <section className="space-y-3">
            <h2 className="font-display text-[22px] leading-none text-brown">
              {profile?.city ? `Coming up in ${profile.city}` : 'Coming up'}
            </h2>
            {nearby.length === 0 ? (
              <div className="card p-6 text-center">
                <span className="inline-flex text-brown" aria-hidden="true"><TreeIcon size={40} /></span>
                <p className="mt-2 font-display text-2xl text-brown">
                  {profile?.city ? `Nothing coming up in ${profile.city} yet` : 'Nothing on the calendar yet'}
                </p>
                <p className="mt-1 text-[15px] font-extrabold text-brown-mid leading-snug">
                  Pick your usual park and a Saturday morning, and host the next one. Six dogs is plenty.
                </p>
                <ul className="mt-3 space-y-1.5 text-left">
                  {HOST_BENEFITS.map((b) => (
                    <li key={b.text} className="flex items-center gap-2 text-[13.5px] font-bold text-brown">
                      <Icon name={b.icon} size={16} />
                      {b.text}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setShowHostSteps((v) => !v)}
                  className="mt-2 block min-h-[36px] text-[13.5px] font-bold text-rose underline underline-offset-2"
                >
                  {showHostSteps ? 'Hide how it works' : 'How hosting works'}
                </button>
                {showHostSteps && (
                  <ol className="mt-1 space-y-2.5 text-left">
                    {HOST_STEPS.map((s, i) => (
                      <li key={s.text} className="flex gap-2">
                        <Icon name={s.icon} size={15} className="mt-0.5 shrink-0 text-brown" />
                        <span className="text-[13px] font-semibold leading-snug text-brown-mid">
                          <span className="font-black text-brown">{i + 1}. </span>{s.text}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ) : (
              <>
                <FilterChips active={packFilter} onPick={setPackFilter} />
                {shown.length === 0 && <NoMatches canHost={canHost} />}
                {shown.map((e) => <PackDayCard key={e.id} event={e} onSave={canHost ? setJoining : undefined} />)}
              </>
            )}
          </section>
        )}

        {view === 'days' && elsewhere.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-[22px] leading-none text-brown">{nearby.length === 0 ? 'Upcoming in nearby cities' : 'Other cities'}</h2>
            {elsewhere.map((e) => <PackDayCard key={e.id} event={e} onSave={canHost ? setJoining : undefined} />)}
          </section>
        )}

        {view === 'days' && newCount > 0 && !!newCity && (
          <button
            type="button"
            onClick={() => pickView('feed')}
            className="flex min-h-[48px] w-full items-center gap-2.5 rounded-2xl border-2 border-brown bg-cream px-3.5 text-left"
          >
            <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full border-2 border-brown bg-note">
              <Icon name="chat-outline" size={18} className="text-brown" />
            </span>
            <span className="min-w-0 flex-1 text-[14px] font-bold text-brown">{newCount} new in the Neighbarkhood</span>
            <Icon name="chevron-right" size={18} className="text-brown" />
          </button>
        )}

        {view === 'days' && events && (listedGroups.length > 0 || canHost) && (
          <section className="space-y-3">
            <h2 className="font-display text-[22px] leading-none text-brown">Standing groups</h2>
            {listedGroups.map((g) => (
              <Link key={g.id} href={`/app/pack/group/${g.id}`} className="card block px-5 py-3.5">
                <p className="font-display text-[20px] leading-tight text-brown break-words">{g.name}</p>
                <p className="text-[13px] font-extrabold text-brown-mid">
                  {packGroupScheduleLabel(g)}{g.tags.length ? ` · ${g.tags.join(', ')}` : ''}{g.status === 'paused' ? ' · Paused' : ''}
                </p>
                <p className="text-[13px] font-extrabold text-brown-mid">
                  {g.memberUids.length} following{g.hostUid === authUser.uid ? ' · You host' : g.memberUids.includes(authUser.uid) ? ' · Following' : ''}
                </p>
              </Link>
            ))}
            {canHost && (
              <Link href="/app/pack/group/new" className="btn-secondary inline-flex min-h-[44px] items-center px-4 py-1.5 text-[15px]">Start a repeating group</Link>
            )}
          </section>
        )}

      </div>

      <JoinSheet
        event={joining}
        onClose={() => setJoining(null)}
        onJoined={(e) => {
          setEvents((list) => list && list.map((x) => (x.id === e.id ? { ...x, attendeeUids: [...x.attendeeUids, authUser.uid] } : x)));
          setJoining(null);
        }}
      />

      {view === 'feed' && !barking && myCity && (
        // Sits above the phone tab bar; the desktop rail leaves the bottom free.
        <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 mx-auto w-full px-4 py-2 lg:bottom-0 lg:max-w-2xl lg:px-8">
          {canHost
            ? <button type="button" onClick={() => setBarking(filter === 'all' || filter === 'mine' ? 'choose' : filter)} className="btn-primary min-h-[52px] w-full">Bark to your neighbors</button>
            : <p className="card px-4 py-2 text-[15px] font-extrabold text-brown-mid">Finish your dog&apos;s profile to post to your neighbors.</p>}
        </div>
      )}
    </div>
  );
}
