import { useEffect, useState, type ComponentProps } from 'react';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, fonts } from '../../constants/theme';
import { useSession } from '../../lib/session';
import { subscribeUnreadCount } from '../../lib/matches';
import { hasSeenTour, markTourSeen, onTourReplay, type TourTab } from '../../lib/tour';
import AppTour from '../../components/AppTour';

/** Live unread count for the Matches tab, like web's bottom-nav badge. */
function useUnreadMatchesBadge(): string | number | undefined {
  const { user } = useSession();
  const uid = user?.uid;
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!uid) {
      setCount(0);
      return undefined;
    }
    return subscribeUnreadCount(uid, setCount);
  }, [uid]);

  if (count <= 0) return undefined;
  return count > 9 ? '9+' : count;
}

type Glyph = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** The same shapes as web/components/AppNav.tsx:
 *  paw = Discover, tree = Pack Day, heart = Matches, puzzle = Playroom, dog = Profile. */
const GLYPHS: Record<'discover' | 'pack' | 'matches' | 'playroom' | 'profile', Glyph> = {
  discover: 'paw',
  pack: 'tree',
  matches: 'heart',
  playroom: 'puzzle',
  profile: 'dog',
};

/** A pink ring round the pill that breathes; still with Reduce Motion. */
function TourRing() {
  const reduce = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (reduce) return undefined;
    pulse.value = withRepeat(withTiming(0.35, { duration: 800, easing: Easing.inOut(Easing.ease) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [reduce, pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return <Animated.View pointerEvents="none" style={[styles.tourRing, style]} />;
}

function TabIcon({
  glyph,
  label,
  focused,
  badge,
  highlight,
}: {
  glyph: Glyph;
  label: string;
  focused: boolean;
  badge?: string | number;
  /** The first-run tour is explaining this tab. */
  highlight?: boolean;
}) {
  // Selected = ink pill with a paper icon; otherwise a plain ink icon.
  const color = focused ? colors.paper : colors.ink;
  return (
    <View style={styles.tabIcon}>
      <View style={[styles.pill, focused && styles.pillActive]}>
        {highlight && <TourRing />}
        <MaterialCommunityIcons name={glyph} size={25} color={color} />
        {/* On the pill's top-right corner, so it never covers the icon. */}
        {badge !== undefined && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        )}
      </View>
      {/* The bar is a fixed height, so its labels grow only a little (UIKit's don't grow at all). */}
      <Text style={styles.label} numberOfLines={1} maxFontSizeMultiplier={1.15}>
        {label}
      </Text>
    </View>
  );
}

/** Whether the first-run tour should be showing for this account. */
function useTourOpen(): [boolean, (open: boolean) => void] {
  const { user, profileComplete, householdOnly } = useSession();
  const uid = user?.uid;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!uid || !profileComplete || householdOnly) {
      setOpen(false);
      return undefined;
    }
    let cancelled = false;
    const check = () => {
      void hasSeenTour(uid).then((seen) => {
        if (!cancelled && !seen) setOpen(true);
      });
    };
    check();
    const off = onTourReplay(check);
    return () => {
      cancelled = true;
      off();
      // Another account signing in must not inherit an open tour.
      setOpen(false);
    };
  }, [uid, profileComplete, householdOnly]);

  return [open, setOpen];
}

export default function TabsLayout() {
  const matchesBadge = useUnreadMatchesBadge();
  const { user, profile } = useSession();
  const [tourOpen, setTourOpen] = useTourOpen();
  const [tourTab, setTourTab] = useState<TourTab | null>(null);

  return (
    <View style={styles.root}>
      <Tabs
        screenListeners={{
          // Tapping a tab mid-tour ends it for good; the tour's own steps
          // navigate without a tab press.
          tabPress: () => {
            if (!tourOpen || !user) return;
            void markTourSeen(user.uid);
            setTourOpen(false);
          },
        }}
        screenOptions={{
          headerShown: false,
          tabBarShowLabel: false,
          tabBarStyle: styles.tabBar,
          sceneStyle: { backgroundColor: colors.sky },
        }}
      >
        <Tabs.Screen
          name="discover"
          options={{
            title: 'Discover',
            tabBarAccessibilityLabel: 'Discover',
            tabBarIcon: ({ focused }) => (
              <TabIcon glyph={GLYPHS.discover} label="Discover" focused={focused} highlight={tourTab === 'discover'} />
            ),
          }}
        />
        <Tabs.Screen
          name="pack"
          options={{
            title: 'Pack',
            tabBarAccessibilityLabel: 'Pack',
            tabBarIcon: ({ focused }) => (
              <TabIcon glyph={GLYPHS.pack} label="Pack" focused={focused} highlight={tourTab === 'pack'} />
            ),
          }}
        />
        <Tabs.Screen
          name="matches"
          options={{
            title: 'Matches',
            tabBarAccessibilityLabel: matchesBadge ? `Matches, ${matchesBadge} unread` : 'Matches',
            tabBarIcon: ({ focused }) => (
              <TabIcon glyph={GLYPHS.matches} label="Matches" focused={focused} badge={matchesBadge} highlight={tourTab === 'matches'} />
            ),
          }}
        />
        <Tabs.Screen
          name="playroom"
          options={{
            title: 'Playroom',
            tabBarAccessibilityLabel: 'Playroom',
            tabBarIcon: ({ focused }) => (
              <TabIcon glyph={GLYPHS.playroom} label="Playroom" focused={focused} highlight={tourTab === 'playroom'} />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Pupfile',
            tabBarAccessibilityLabel: 'Pupfile',
            tabBarIcon: ({ focused }) => (
              <TabIcon glyph={GLYPHS.profile} label="Pupfile" focused={focused} highlight={tourTab === 'profile'} />
            ),
          }}
        />
      </Tabs>
      {tourOpen && user && (
        <AppTour
          key={user.uid}
          uid={user.uid}
          dogName={profile?.name}
          bottom={styles.tabBar.height + 10}
          onStep={setTourTab}
          onDone={() => setTourOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabBar: {
    backgroundColor: colors.paper,
    borderTopColor: colors.ink,
    borderTopWidth: 2,
    height: 74,
    paddingTop: 6,
    paddingBottom: 8,
  },
  tabIcon: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 68,
  },
  pill: {
    width: 52,
    height: 32,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: colors.ink,
  },
  tourRing: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    left: -4,
    right: -4,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: colors.primary,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 15,
    color: colors.ink,
    marginTop: 3,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 3,
    backgroundColor: colors.ink,
    borderWidth: 2,
    borderColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.paper, fontFamily: fonts.black, fontSize: 12, lineHeight: 15 },
});
