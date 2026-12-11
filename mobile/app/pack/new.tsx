// mobile/app/pack/new.tsx
// Host a Pack Day: pick a plan (or make your own), choose a spot, check the flyer, post.
// Mirrors web/app/app/pack/new/page.tsx. The server (createPackDay) re-validates everything;
// the checks here only show mistakes early.

import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors } from '../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, PinkButton } from '../../components/pack/kit';
import { useSession } from '../../lib/session';
import { createPackDay, listHostPlaceNames, packDayErrorMessage } from '../../lib/packDay';
import { getHeroPhoto } from '../../lib/photos';
import { resolveHeroIndex } from '../../lib/coverPhoto';
import { trackEvent } from '../../lib/analytics';
import { buildPackDayPlans, localStartMs, relativeWhenLabel, suggestedSpots } from '../../../shared/packDayPlans';
import type { PackDayPlan } from '../../../shared/packDayPlans';
import { EMPTY_DRAFT, draftFromPlan, draftProblem, patchDraft } from '../../../shared/packHostDraft';
import type { HostDraft } from '../../../shared/packHostDraft';
import PlanPicker from '../../components/packHost/PlanPicker';
import HostTicket from '../../components/packHost/HostTicket';
import FlyerPreview from '../../components/packHost/FlyerPreview';
import HostBottomBar from '../../components/packHost/HostBottomBar';
import type { SavedDogProfile } from '../../lib/profile';

type Step = 'plans' | 'custom' | 'flyer';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack');
}

function HostFlow({ uid, profile }: { uid: string; profile: SavedDogProfile }) {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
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

  const [step, setStep] = useState<Step>(mode === 'custom' ? 'custom' : 'plans');
  // The screen that set the draft, so "Change" on the flyer goes back to it.
  const [origin, setOrigin] = useState<'plans' | 'custom'>('plans');
  const [planId, setPlanId] = useState<string | null>(null);
  const [draft, setDraft] = useState<HostDraft>(EMPTY_DRAFT);
  const [spots, setSpots] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    const problem = draftProblem(draft, Date.now());
    if (problem) { setError(problem); return; }
    setOrigin(step === 'custom' ? 'custom' : 'plans');
    setAccepted(false);
    go('flyer');
  }

  async function post() {
    if (busy) return;
    if (!accepted) { setError('Tick the rules box to post'); return; }
    const problem = draftProblem(draft, Date.now());
    const startsAtMs = draft.localDate ? localStartMs(draft.localDate, draft.localTime) : null;
    if (problem || !draft.localDate || startsAtMs === null) { setError(problem ?? 'Pick a date and time.'); return; }
    setBusy(true);
    setError(null);
    try {
      const eventId = await createPackDay({
        title: draft.title.trim(),
        format: draft.format,
        startsAtMs,
        durationMinutes: draft.durationMinutes,
        localDate: draft.localDate,
        localTime: draft.localTime,
        placeName: draft.placeName.trim(),
        note: draft.note.trim(),
        capacity: draft.capacity,
        acceptedRules: true,
      });
      trackEvent('packday_created', { format: draft.format, capacity: draft.capacity });
      // Replace, so Back from the new event returns to the list, not the form.
      router.replace({ pathname: '/pack/[id]', params: { id: eventId, new: '1' } });
    } catch (err) {
      setError(packDayErrorMessage(err, 'We couldn’t create your Pack Day. Try again.'));
      setBusy(false);
    }
  }

  const when = draft.localDate ? relativeWhenLabel(draft.localDate, draft.localTime, now) : '';
  const back = step === 'plans' ? goBack : step === 'custom' ? () => go('plans') : () => go(origin);
  const title = step === 'custom' ? 'Make my own' : 'Host a Pack Day';

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader title={step === 'flyer' ? 'Host a Pack Day · Step 2 of 2' : step === 'plans' ? 'Host a Pack Day · Step 1 of 2' : title} onBack={back} backLabel={step === 'plans' ? 'Back to Pack Days' : 'Back'} />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {step === 'plans' && (
            <PlanPicker
              dogName={dogName} dogPhoto={dogPhoto} plans={plans} selectedId={planId} placeName={draft.placeName}
              suggestions={spots} now={now}
              onSelect={(p) => { setPlanId(p.id); setError(null); setDraft((d) => ({ ...draftFromPlan(p, d.placeName, dogName), note: d.note })); }}
              onPlace={(placeName) => patch({ placeName })}
              onChange={() => go('custom')}
              onMakeOwn={() => { setPlanId(null); setDraft((d) => ({ ...EMPTY_DRAFT, placeName: d.placeName, note: d.note })); go('custom'); }}
            />
          )}
          {step === 'custom' && <HostTicket draft={draft} now={now} suggestions={spots} onPatch={edit} />}
          {step === 'flyer' && (
            <FlyerPreview
              draft={draft} dogName={dogName} dogPhoto={dogPhoto} city={profile.city ?? ''} now={now}
              accepted={accepted} onAccept={(v) => { setAccepted(v); setError(null); }}
              onChangeTitle={() => go('custom')} onChangeWhen={() => go('custom')} onChangeCount={() => go('custom')} onNote={(note) => patch({ note })}
              onChangeWhere={() => go(origin)}
            />
          )}
        </ScrollView>

        {step === 'flyer' ? (
          <HostBottomBar top={accepted ? draft.title : 'Tick the rules box to post'} bottom={accepted ? when : undefined} error={error} label="Post it" looksOff={!accepted} busy={busy} onPress={() => void post()} />
        ) : (
          <HostBottomBar
            top={step === 'plans' && !plan ? 'Pick a plan' : when || 'Pick a day'}
            bottom={draft.placeName.trim() || 'Then pick where to meet'}
            error={error} label="See flyer" looksOff={!ready} onPress={seeFlyer}
          />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function NewPackDayScreen() {
  const { user, profile, profileComplete, loading: sessionLoading } = useSession();

  if (sessionLoading) {
    return (
      <SafeAreaView style={styles.center}>
        <Gingham />
        <ActivityIndicator color={colors.ink} size="large" />
      </SafeAreaView>
    );
  }

  if (!user || !profileComplete || !profile) {
    return (
      <SafeAreaView style={styles.center}>
        <Gingham />
        <View style={styles.gateIcon}><Glyph name="paw" size={40} /></View>
        <Heading size={26} style={styles.gateTitle}>{user ? 'Add your dog first' : 'Sign in to host a Pack Day'}</Heading>
        <PinkButton
          label={user ? 'Set up my dog' : 'Sign in or sign up'}
          onPress={() => (user ? router.replace('/(tabs)/profile') : router.replace('/welcome'))}
          style={styles.gateBtn}
        />
      </SafeAreaView>
    );
  }

  return <HostFlow uid={user.uid} profile={profile} />;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  center: { flex: 1, backgroundColor: colors.sky, alignItems: 'center', justifyContent: 'center', padding: 32 },
  gateIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  gateTitle: { textAlign: 'center', marginBottom: 18 },
  gateBtn: { alignSelf: 'stretch' },
  content: { padding: 16, paddingTop: 4, paddingBottom: 24, gap: 12 },
});
