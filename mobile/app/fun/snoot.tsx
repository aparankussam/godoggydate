// mobile/app/fun/snoot.tsx
// Snoot Boop — a shameless one-tap toy. The dog's hero photo is a boop-able
// snoot: tap it, it squishes, a "boop" plays, your palm buzzes, a counter
// climbs, and milestone titles unlock. The only number shown is a literal count
// of YOUR OWN taps (see lib/boops.ts) — nothing about the dog is asserted, so
// it's honest candy. Count is local-first + debounced; the network is never in
// the tap loop.

import { useEffect, useRef, useState, type ComponentType, type ComponentProps } from 'react';
import { Alert, Animated, AppState, Easing, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View, Image } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import type { AudioPlayer } from 'expo-audio';
import { colors, fonts, radius, shadow } from '../../constants/theme';
import { BackHeader, Gingham, Glyph, PaperButton, PinkButton } from '../../components/pack/kit';
import { useSession } from '../../lib/session';
import { getHeroPhoto } from '../../lib/photos';
import { captureAndShare } from '../../lib/shareCard';
import { webUrl } from '../../lib/webLinks';
import { trackEvent } from '../../lib/analytics';
import { resolveHeroIndex } from '../../lib/coverPhoto';
import type BarkRecorderType from '../../components/playroom/BarkRecorder';
import NextToy from '../../components/playroom/NextToy';
import { useCharms } from '../../lib/charms';
import {
  loadBoops,
  persistBoops,
  localDateStr,
  milestoneAt,
  nextMilestone,
  crossedMilestone,
  computeEnergy,
  unlockedStickers,
  MAX_ENERGY,
  type BoopState,
} from '../../lib/boops';
import BrandLogo from '../../components/BrandLogo';

const CONFETTI = ['🐾', '🐾', '🐾', '✨', '🦴', '🐾'];

// ── Boop sounds ──────────────────────────────────────────────────────────────
// Web synthesises a soft sine "boop" whose pitch climbs with the tap streak
// (400 Hz + 28 Hz per step, streak 0–12; web/lib/feedback.ts). The app plays
// the same boop pre-rendered at streak 0, 3, 6, 9 and 12, plus web's milestone
// chime; scripts/make-boop-sounds.cjs makes the files.
/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles static assets through require() */
const BOOP_SOUNDS: number[] = [
  require('../../assets/sounds/boop-1.wav'),
  require('../../assets/sounds/boop-2.wav'),
  require('../../assets/sounds/boop-3.wav'),
  require('../../assets/sounds/boop-4.wav'),
  require('../../assets/sounds/boop-5.wav'),
];
const MILESTONE_SOUND: number = require('../../assets/sounds/milestone.wav');
const EXTRA_SOUNDS = {
  pop: require('../../assets/sounds/pop.wav') as number,
  squeak: require('../../assets/sounds/squeak.wav') as number,
  bubble: require('../../assets/sounds/bubble.wav') as number,
  howl: require('../../assets/sounds/howl.wav') as number,
};
/* eslint-enable @typescript-eslint/no-require-imports */

type SoundChoice = 'boop' | 'bark' | keyof typeof EXTRA_SOUNDS;

// What a tap sounds like. `charms` is how many charms on the collar unlock it
// (see lib/charms.ts); the bark is the owner's own recording.
const SOUND_OPTIONS: { id: SoundChoice; label: string; emoji: string; charms: number }[] = [
  { id: 'boop', label: 'Boop', emoji: '👃', charms: 0 },
  { id: 'bark', label: 'Real bark', emoji: '🎤', charms: 0 },
  { id: 'pop', label: 'Pop', emoji: '🫧', charms: 0 },
  { id: 'squeak', label: 'Squeaky toy', emoji: '🧸', charms: 3 },
  { id: 'bubble', label: 'Bubble', emoji: '🔮', charms: 6 },
  { id: 'howl', label: 'Howl', emoji: '🐺', charms: 9 },
];
const SOUND_KEY = (uid: string) => `snootSound:${uid}`;
/** The pre-rendered boop closest to web's pitch for this streak (0–12). */
function boopSoundIndex(streak: number): number {
  return Math.max(0, Math.min(BOOP_SOUNDS.length - 1, Math.round(streak / 3)));
}

/**
 * Loads the boop players for as long as the screen is open. Sound is a bonus:
 * expo-audio is imported lazily so a binary built without it, or any audio
 * error, leaves the toy silent instead of breaking it. The 'ambient' audio
 * session (playsInSilentMode false, mixing) respects the silent switch and
 * leaves the owner's music playing.
 */
function useBoopSounds(barkUri: string | null, barkVersion: number) {
  const players = useRef<{ boops: AudioPlayer[]; milestone: AudioPlayer; extras: Record<string, AudioPlayer> } | null>(null);
  const bark = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    let cancelled = false;
    const created: AudioPlayer[] = [];
    import('expo-audio')
      .then((audio) => {
        if (cancelled) return;
        // Play with the silent switch on too: a toy you tap for its sound is silent otherwise.
        audio.setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(() => {});
        const make = (source: number) => {
          const player = audio.createAudioPlayer(source);
          created.push(player);
          return player;
        };
        const extras: Record<string, AudioPlayer> = {};
        for (const [id, source] of Object.entries(EXTRA_SOUNDS)) {
          const player = make(source);
          player.shouldCorrectPitch = false; // the rate change should lift the pitch
          extras[id] = player;
        }
        players.current = { boops: BOOP_SOUNDS.map((s) => make(s)), milestone: make(MILESTONE_SOUND), extras };
      })
      .catch(() => {
        players.current = null;
      });
    return () => {
      cancelled = true;
      players.current = null;
      created.forEach((player) => {
        try { player.remove(); } catch { /* already gone */ }
      });
    };
  }, []);

  // The owner's own recording of their dog, when they've made one.
  useEffect(() => {
    if (!barkUri) return undefined;
    let cancelled = false;
    let player: AudioPlayer | null = null;
    import('expo-audio')
      .then((audio) => {
        if (cancelled) return;
        player = audio.createAudioPlayer(barkUri);
        // Let the rate change the pitch, so a fast rally sounds like an excited dog.
        player.shouldCorrectPitch = false;
        bark.current = player;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      bark.current = null;
      try { player?.remove(); } catch { /* already gone */ }
    };
  }, [barkUri, barkVersion]);

  function play(player: AudioPlayer | undefined | null) {
    if (!player) return;
    try {
      // Rewind so a rapid run of taps restarts the sound each time.
      player.seekTo(0).catch(() => {});
      player.play();
    } catch {
      /* sound is optional */
    }
  }

  return {
    boop: (streak: number, choice: SoundChoice) => {
      const rate = 1 + streak * 0.05;
      const custom = choice === 'bark' ? bark.current : choice === 'boop' ? null : players.current?.extras[choice];
      if (custom) {
        try { custom.setPlaybackRate(rate); } catch { /* keep normal speed */ }
        play(custom);
      } else {
        play(players.current?.boops[boopSoundIndex(streak)]);
      }
    },
    milestone: () => play(players.current?.milestone),
  };
}

export default function SnootScreen() {
  const { user, profile } = useSession();
  const dogId = user?.uid ?? '';
  const dogName = profile?.name?.trim() || 'Your dog';
  const photo = getHeroPhoto(profile?.photos, resolveHeroIndex(profile));

  const [state, setState] = useState<BoopState>({ allTime: 0, todayCount: 0, todayDate: '', energy: MAX_ENERGY, energyAtMs: Date.now() });
  const [ready, setReady] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [, setTick] = useState(0); // 1s heartbeat so the energy meter refills visibly
  const badgeRef = useRef<View>(null);
  const [barkUri, setBarkUri] = useState<string | null>(null);
  // A re-recording keeps the same file path, so this bumps to reload the player.
  const [barkVersion, setBarkVersion] = useState(0);
  const [recording, setRecording] = useState(false);
  // Loaded on demand, like the boop sounds: a binary built without expo-audio
  // or expo-file-system must still open this screen.
  const [Recorder, setRecorder] = useState<ComponentType<ComponentProps<typeof BarkRecorderType>> | null>(null);
  const sounds = useBoopSounds(barkUri, barkVersion);
  const { earned } = useCharms(user?.uid);
  const [choice, setChoice] = useState<SoundChoice>('boop');
  useEffect(() => {
    if (!dogId) return;
    AsyncStorage.getItem(SOUND_KEY(dogId)).then((v) => {
      if (SOUND_OPTIONS.some((o) => o.id === v)) setChoice(v as SoundChoice);
    }).catch(() => {});
  }, [dogId]);
  const pickSound = (id: SoundChoice) => {
    const option = SOUND_OPTIONS.find((o) => o.id === id);
    if (!option) return;
    if (earned.length < option.charms) {
      Alert.alert('Still locked', `Try ${option.charms - earned.length} more toy${option.charms - earned.length === 1 ? '' : 's'} in the Playroom to earn charms and unlock this sound.`);
      return;
    }
    if (id === 'bark' && !barkUri) { openRecorder(); return; }
    setChoice(id);
    AsyncStorage.setItem(SOUND_KEY(dogId), id).catch(() => {});
    sounds.boop(0, id);
  };
  useEffect(() => {
    import('../../lib/myBark').then((m) => setBarkUri(m.myBarkUri(dogId))).catch(() => {});
  }, [dogId]);
  const openRecorder = () => {
    if (Recorder) { setRecording(true); return; }
    import('../../components/playroom/BarkRecorder')
      .then((m) => { setRecorder(() => m.default); setRecording(true); })
      .catch(() => Alert.alert('Not on this version', 'Update the app to record a bark.'));
  };

  // Escalating streak: rapid consecutive boops build a rising "beat" (a
  // stronger haptic and a higher-pitched boop).
  const lastBoopMs = useRef(0);
  const streak = useRef(0);

  // Animations.
  const squish = useRef(new Animated.Value(1)).current;
  const celebrate = useRef(new Animated.Value(0)).current;
  const confettiAnims = useRef(CONFETTI.map(() => new Animated.Value(0))).current;
  const reduce = useReducedMotion();

  // Debounced persistence — never write on every tap.
  const pending = useRef<BoopState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const flushPending = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (pending.current) { void persistBoops(dogId, pending.current); pending.current = null; }
  };

  useEffect(() => {
    if (!dogId) return;
    let active = true;
    loadBoops(dogId).then((s) => {
      if (active) {
        setState(s);
        setReady(true);
      }
    });
    trackEvent('snoot_open');
    // Flush pending boops when the app backgrounds — catches the common iOS
    // swipe-away-to-kill, where an unmount cleanup may not run.
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') flushPending();
    });
    return () => {
      active = false;
      sub.remove();
      flushPending();
    };
  }, [dogId]);

  // 1s heartbeat so the zoomies-energy meter visibly refills while you watch.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const schedulePersist = (next: BoopState) => {
    pending.current = next;
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (pending.current) persistBoops(dogId, pending.current);
      pending.current = null;
    }, 400);
  };

  function runConfetti() {
    if (reduce) {
      // Reduce Motion: no falling confetti or pop; the banner just shows, then goes.
      Animated.sequence([
        Animated.timing(celebrate, { toValue: 1, duration: 0, useNativeDriver: true }),
        Animated.timing(celebrate, { toValue: 0, duration: 0, delay: 1400, useNativeDriver: true }),
      ]).start();
      return;
    }
    confettiAnims.forEach((v) => v.setValue(0));
    Animated.stagger(
      40,
      confettiAnims.map((v) =>
        Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ),
    ).start();
    Animated.sequence([
      Animated.spring(celebrate, { toValue: 1, friction: 5, useNativeDriver: true }),
      Animated.timing(celebrate, { toValue: 0, duration: 500, delay: 900, useNativeDriver: true }),
    ]).start();
  }

  function boop() {
    if (!ready) return;
    const now = Date.now();
    // Zoomies energy gate — out of energy means a playful breather, not an error.
    const curEnergy = computeEnergy(stateRef.current.energy, stateRef.current.energyAtMs, now);
    if (curEnergy <= 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      streak.current = 0;
      return;
    }

    const before = stateRef.current.allTime;
    const after = before + 1;
    // Recompute the day each tap so a session left open across midnight rolls
    // the daily counter over instead of crediting today's boops to yesterday.
    const today = localDateStr();
    const sameDay = stateRef.current.todayDate === today;
    const next: BoopState = {
      allTime: after,
      todayCount: (sameDay ? stateRef.current.todayCount : 0) + 1,
      todayDate: today,
      energy: curEnergy - 1,
      energyAtMs: now,
    };
    setState(next);
    schedulePersist(next);

    // Squish + spring back.
    squish.stopAnimation();
    Animated.sequence([
      Animated.timing(squish, { toValue: 0.86, duration: 70, useNativeDriver: true }),
      Animated.spring(squish, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true }),
    ]).start();

    // Rising "beat": rapid consecutive boops escalate the haptic; a pause resets.
    if (now - lastBoopMs.current < 600) streak.current = Math.min(streak.current + 1, 12);
    else streak.current = 0;
    lastBoopMs.current = now;

    const milestone = crossedMilestone(before, after);
    if (milestone) {
      // Persist the milestone count IMMEDIATELY, bypassing the 400ms debounce.
      // A milestone crossing earns a sticker, and the profile tab re-reads the
      // boop count on focus — if the owner boops to a milestone and darts back
      // within the debounce window, an un-flushed count would leave the
      // just-earned sticker missing until the next focus.
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      pending.current = null;
      void persistBoops(dogId, next);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      sounds.milestone();
      runConfetti();
      trackEvent('snoot_milestone', { count: milestone.count, title: milestone.title });
    } else {
      const style = streak.current >= 8
        ? Haptics.ImpactFeedbackStyle.Heavy
        : streak.current >= 4
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light;
      Haptics.impactAsync(style).catch(() => {});
      // Pitch climbs with the streak for a satisfying rally, as on web.
      sounds.boop(streak.current, choice);
    }
  }

  async function shareBadge() {
    if (sharing) return;
    setSharing(true);
    trackEvent('snoot_share_click', { all_time: state.allTime });
    const result = await captureAndShare(
      badgeRef,
      `${dogName.toLowerCase().replace(/\s+/g, '-')}-boops.png`,
      `${dogName}'s snoot`,
      {
        // Web's caption and link.
        caption: `I've booped ${dogName}'s snoot ${state.allTime.toLocaleString()} times Boop your own dog on GoDoggyDate.`,
        url: webUrl('/'),
      },
    );
    if (result === 'shared') trackEvent('snoot_shared', { all_time: state.allTime, method: 'native_share' });
    if (result === 'unavailable') Alert.alert('Sharing unavailable', 'This device can’t share files right now.');
    setSharing(false);
  }

  const title = milestoneAt(state.allTime);
  const next = nextMilestone(state.allTime);
  const energy = ready ? computeEnergy(state.energy, state.energyAtMs, Date.now()) : MAX_ENERGY;
  const energyPct = Math.round((energy / MAX_ENERGY) * 100);
  const outOfZoomies = energy <= 0;
  const stickerCount = unlockedStickers(state.allTime).length;

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />

      <BackHeader title="Snoot Boop" onBack={() => router.back()} />

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.prompt}>Boop the snoot</Text>

        <View style={styles.stage}>
          {/* Confetti burst overlay */}
          {confettiAnims.map((v, i) => {
            const tx = (i - CONFETTI.length / 2) * 34;
            return (
              <Animated.Text
                key={i}
                pointerEvents="none"
                style={[
                  styles.confetti,
                  {
                    opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                    transform: [
                      { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -160] }) },
                      { translateX: tx },
                      { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.3] }) },
                    ],
                  },
                ]}
              >
                {CONFETTI[i]}
              </Animated.Text>
            );
          })}

          <Pressable
            onPress={boop}
            disabled={!ready}
            accessibilityRole="button"
            accessibilityLabel={`Boop ${dogName}'s snoot`}
            accessibilityHint={`${state.allTime} boops so far`}
          >
            <Animated.View style={[styles.snoot, { transform: [{ scale: squish }] }]}>
              {photo ? (
                <Image source={{ uri: photo }} style={styles.snootPhoto} />
              ) : (
                <Text style={styles.snootEmoji}>🐽</Text>
              )}
            </Animated.View>
          </Pressable>
        </View>

        {/* Milestone title */}
        <Animated.View style={{ transform: [{ scale: celebrate.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] }) }] }}>
          {title ? (
            <Text style={styles.milestoneTitle}>{title.title}</Text>
          ) : (
            <Text style={styles.milestoneTitleMuted}>Boop to earn your first title…</Text>
          )}
        </Animated.View>

        {/* Counters */}
        <View style={styles.counters}>
          <View style={styles.counter}>
            <Text style={styles.counterNum}>{state.todayCount.toLocaleString()}</Text>
            <Text style={styles.counterLabel}>today</Text>
          </View>
          <View style={styles.counterDivider} />
          <View style={styles.counter}>
            <Text style={styles.counterNum}>{state.allTime.toLocaleString()}</Text>
            <Text style={styles.counterLabel}>all time</Text>
          </View>
        </View>

        {next && (
          <Text style={styles.nextLine}>
            {(next.count - state.allTime).toLocaleString()} more boop{next.count - state.allTime === 1 ? '' : 's'} to {next.title}
          </Text>
        )}

        {/* Zoomies energy meter */}
        <View style={styles.energyWrap}>
          <View style={styles.energyHead}>
            <View style={styles.energyLabelRow}><Glyph name="lightning-bolt" size={15} /><Text style={styles.energyLabel}>Zoomies</Text></View>
            <Text style={styles.energyVal}>{energy}/{MAX_ENERGY}</Text>
          </View>
          <View style={styles.energyTrack}>
            <View style={[styles.energyFill, { width: `${energyPct}%`, backgroundColor: outOfZoomies ? colors.brownMid : colors.ink }]} />
          </View>
          {outOfZoomies && (
            <Text style={styles.energyNote}>{dogName} needs a breather — zoomies refill over time.</Text>
          )}
        </View>

        <View style={styles.snootActions}>
          <PinkButton
            label={sharing ? 'Rendering…' : 'Share count'}
            icon="export-variant"
            onPress={shareBadge}
            busy={sharing}
            disabled={state.allTime === 0}
            style={styles.actionBtn}
          />
          {stickerCount > 0 && (
            <PaperButton
              label={`Sticker Studio · ${stickerCount}`}
              icon="sticker-emoji"
              onPress={() => router.push('/fun/sticker-studio')}
              style={styles.actionBtn}
            />
          )}
        </View>
        <Text style={styles.soundHead}>Tap sound</Text>
        <View style={styles.soundRow}>
          {SOUND_OPTIONS.map((o) => {
            const locked = earned.length < o.charms;
            const on = choice === o.id && (o.id !== 'bark' || !!barkUri);
            return (
              <Pressable
                key={o.id}
                onPress={() => pickSound(o.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: locked }}
                accessibilityLabel={locked ? `${o.label}, locked` : o.id === 'bark' && !barkUri ? 'Record a real bark' : o.label}
                style={[styles.soundChip, on && styles.soundChipOn, locked && styles.soundChipLocked]}
              >
                <Text style={styles.soundEmoji}>{locked ? '🔒' : o.emoji}</Text>
                <Text style={[styles.soundLabel, on && { color: colors.cream }]}>{o.id === 'bark' && !barkUri ? 'Record bark' : o.label}</Text>
                {locked && <Text style={styles.soundLock}>{o.charms} charms</Text>}
              </Pressable>
            );
          })}
        </View>
        {barkUri && <PaperButton small label={`Re-record ${dogName}'s bark`} icon="microphone" onPress={openRecorder} />}
        <NextToy current="snoot" />
      </ScrollView>

      {Recorder && <Recorder
        visible={recording}
        uid={dogId}
        dogName={dogName}
        hasBark={!!barkUri}
        onClose={() => setRecording(false)}
        onChange={(uri) => {
          setBarkUri(uri);
          setBarkVersion((v) => v + 1);
          const next: SoundChoice = uri ? 'bark' : 'boop';
          setChoice(next);
          AsyncStorage.setItem(SOUND_KEY(dogId), next).catch(() => {});
        }}
      />}

      {/* Off-screen capturable badge */}
      <View style={styles.offscreen} pointerEvents="none">
        <View ref={badgeRef} collapsable={false} style={styles.badge}>
          <LinearGradient colors={['#4A3F6E', '#B45309', '#FF5C8D']} locations={[0, 0.6, 1]} style={StyleSheet.absoluteFill} />
          {photo ? <Image source={{ uri: photo }} style={styles.badgePhoto} /> : <Text style={styles.badgeEmoji}>🐽</Text>}
          <Text style={styles.badgeCount}>{state.allTime.toLocaleString()}</Text>
          <Text style={styles.badgeLabel}>boops and counting</Text>
          <Text style={styles.badgeName}>{dogName}&apos;s snoot{title ? ` · ${title.title}` : ''}</Text>
          <View style={styles.badgeFooter}>
            <BrandLogo height={26} />
            <Text style={styles.badgeUrl}>godoggydate.com</Text>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const SNOOT = 240;

const styles = StyleSheet.create({
  soundHead: { fontFamily: fonts.display, fontSize: 18, color: colors.ink, marginTop: 6, alignSelf: 'flex-start' },
  soundRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignSelf: 'stretch' },
  soundChip: { minWidth: 96, flexGrow: 1, alignItems: 'center', gap: 2, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream },
  soundChipOn: { backgroundColor: colors.ink },
  soundChipLocked: { opacity: 0.55 },
  soundEmoji: { fontSize: 22 },
  soundLabel: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
  soundLock: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid },
  container: { flex: 1, backgroundColor: colors.sky },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  back: { fontFamily: fonts.bold, fontSize: 16, color: colors.rose, width: 48 },
  headerTitle: { fontFamily: fonts.display, fontSize: 18, color: colors.brown },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16, gap: 18 },
  prompt: { fontFamily: fonts.display, fontSize: 26, color: colors.ink },
  stage: { width: SNOOT + 40, height: SNOOT + 40, alignItems: 'center', justifyContent: 'center' },
  confetti: { position: 'absolute', fontSize: 30, zIndex: 5 },
  snoot: {
    width: SNOOT,
    height: SNOOT,
    borderRadius: SNOOT / 2,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: colors.ink,
    ...shadow.card,
  },
  snootPhoto: { width: '100%', height: '100%', resizeMode: 'cover' },
  snootEmoji: { fontSize: 120 },
  milestoneTitle: { fontFamily: fonts.display, fontSize: 24, color: colors.ink },
  milestoneTitleMuted: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  counters: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  counter: { alignItems: 'center' },
  counterNum: { fontFamily: fonts.display, fontSize: 36, color: colors.ink },
  counterLabel: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
  counterDivider: { width: 2, height: 40, backgroundColor: colors.ink, opacity: 0.3 },
  nextLine: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink, textAlign: 'center' },
  energyWrap: { alignSelf: 'stretch', gap: 6 },
  energyHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  energyLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  energyLabel: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
  energyVal: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
  energyTrack: { height: 14, borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream, overflow: 'hidden' },
  energyFill: { height: '100%' },
  energyNote: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink, textAlign: 'center', marginTop: 2 },
  snootActions: { flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', alignSelf: 'stretch' },
  actionBtn: { flexGrow: 1 },
  shareButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    ...shadow.button,
  },
  shareText: { fontFamily: fonts.black, fontSize: 15, color: colors.white },
  studioButton: {
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.full,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  studioText: { fontFamily: fonts.black, fontSize: 14, color: colors.rose },
  // Off-screen render for the share badge — laid out but not visible.
  offscreen: { position: 'absolute', top: -1000, left: 0 },
  badge: {
    width: 300,
    height: 380,
    borderRadius: radius.xl,
    overflow: 'hidden',
    alignItems: 'center',
    paddingTop: 36,
    paddingHorizontal: 20,
  },
  badgePhoto: { width: 120, height: 120, borderRadius: 60, borderWidth: 3, borderColor: 'rgba(255,255,255,0.35)' },
  badgeEmoji: { fontSize: 96 },
  badgeCount: { fontFamily: fonts.display, fontSize: 68, color: '#fff', marginTop: 12 },
  badgeLabel: { fontFamily: fonts.black, fontSize: 13, color: 'rgba(255,255,255,0.85)', textTransform: 'uppercase', letterSpacing: 1.5, marginTop: -4 },
  badgeName: { fontFamily: fonts.bold, fontSize: 15, color: 'rgba(255,255,255,0.92)', marginTop: 14, textAlign: 'center' },
  badgeFooter: {
    position: 'absolute',
    bottom: 18,
    left: 20,
    right: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
    paddingTop: 10,
  },
  badgeUrl: { fontFamily: fonts.bold, fontSize: 12, color: 'rgba(255,255,255,0.6)' },
});
