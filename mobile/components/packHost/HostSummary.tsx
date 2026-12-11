// mobile/components/packHost/HostSummary.tsx
// "Your Pack Day": what the host sees once it is posted. Header, the two tiles,
// place and check-in time, who's coming (one note per dog), the chat and the
// actions. No "Edit details" (owner decision). Mirrors the web HostSummary.

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Glyph, PaperButton, PinkButton } from '../pack/kit';
import { PACK_DAY_FORMATS, mapsSearchUrl } from '../../../shared/packDay';
import type { PackDay } from '../../../shared/packDay';
import { dogMixSummary } from '../../../shared/packGroup';
import { absoluteWhenLabel, relativeWhenLabel } from '../../../shared/packDayPlans';
import { attendeeTag, checkinTime, startsIn, timeSpan } from '../../../shared/packHostView';
import type { DogProfile } from '../../../shared/types';
import { humanName } from '../../../shared/safetyWording';
import { latestPackDayMessage } from '../../lib/packDay';
import type { PackDayAttendee } from '../../lib/packDay';
import { PackDayPicture } from './PlanPicker';
import InviteMatches from './InviteMatches';

interface Props {
  event: PackDay;
  uid: string;
  attendees: PackDayAttendee[];
  nowMs: number;
  busy: boolean;
  onReport: (attendee: PackDayAttendee) => void;
  onShare: () => void;
  onCalendar: () => void;
  onCancel: () => void;
  /** Event-day check-in ("I'm here" and the QR), kept above Cancel. */
  checkin?: ReactNode;
  /** Matches already invited this screen view, shared with the posted state. */
  invited: ReadonlyMap<string, 'sending' | 'sent'>;
  onInvited: (matchId: string, status: 'sending' | 'sent' | null) => void;
}

const SIZE_LABEL: Record<string, string> = { S: 'Small', M: 'Medium', L: 'Large', XL: 'Extra large' };
const AGE_LABEL: Record<string, string> = { puppy: 'Puppy', adult: 'Adult', senior: 'Senior' };

/** "Corgi Mix · Small · Adult", leaving out whatever the owner didn't give. */
function factsLine(dog: PackDayAttendee['profile']): string {
  return [dog.breed?.trim(), SIZE_LABEL[dog.size ?? ''], AGE_LABEL[dog.age ?? '']].filter(Boolean).join(' · ');
}

export default function HostSummary({ event, uid, attendees, nowMs, busy, onReport, onShare, onCalendar, onCancel, checkin, invited, onInvited }: Props) {
  const [inviting, setInviting] = useState(false);
  const [latest, setLatest] = useState<{ text: string; fromUserId: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void latestPackDayMessage(event.id).then((m) => alive && setLatest(m));
    return () => { alive = false; };
  }, [event.id]);
  const latestFrom = latest && (latest.fromUserId === uid ? 'You' : attendees.find((a) => a.uid === latest.fromUserId)?.name);
  const host = attendees.find((a) => a.uid === event.hostUid);
  const count = event.attendeeUids.length;
  const dots = Array.from({ length: Math.min(event.capacity, 24) }, (_, i) => i < count);
  const when = relativeWhenLabel(event.localDate, event.localTime, new Date(nowMs));

  return (
    <View style={styles.box}>
      <View style={styles.hero}>
        <PackDayPicture format={event.format} photo={host?.photo ?? null} style={styles.heroPic} />
        <View style={styles.hosting}><Text style={styles.hostingText}>You’re hosting</Text></View>
      </View>
      <View>
        <Text style={styles.kicker}>{PACK_DAY_FORMATS[event.format].label} · {when}</Text>
        <Text style={styles.title} accessibilityRole="header">{event.title}</Text>
      </View>

      <View style={styles.tiles}>
        <View style={styles.tile} accessible accessibilityLabel={`Starts in ${startsIn(event.startsAtMs, nowMs)}, ${timeSpan(event.localTime, event.durationMinutes)}`}>
          <Text style={styles.tileLabel}>STARTS IN</Text>
          <Text style={styles.tileBig}>{startsIn(event.startsAtMs, nowMs)}</Text>
          <Text style={styles.tileSmall}>{timeSpan(event.localTime, event.durationMinutes)}</Text>
        </View>
        <View style={styles.tile} accessible accessibilityLabel={`Going, ${count} of ${event.capacity}`}>
          <Text style={styles.tileLabel}>GOING</Text>
          <Text style={styles.tileBig}>{count} of {event.capacity}</Text>
          <View style={styles.dots}>
            {dots.map((on, i) => <View key={i} style={[styles.dot, on && styles.dotOn]} />)}
          </View>
        </View>
      </View>

      <View style={[styles.tile, styles.place]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.placeName}>{event.placeName}</Text>
          <Text style={styles.tileSmall}>Check-in opens at {checkinTime(event.localTime)}</Text>
          {event.note ? <Text style={styles.hostNote}>“{event.note}”</Text> : null}
        </View>
        <Pressable
          onPress={() => Linking.openURL(mapsSearchUrl(event)).catch(() => undefined)}
          accessibilityRole="link"
          accessibilityLabel={`Directions to ${event.placeName}`}
          style={styles.link}
        >
          <Text style={styles.linkText}>Directions</Text>
        </Pressable>
      </View>

      <View style={styles.going}>
        <Text style={styles.goingTitle} accessibilityRole="header">Who’s coming</Text>
        {attendees.length > 0 && <Text style={styles.tileSmall}>{dogMixSummary(attendees.map((a) => a.profile as unknown as DogProfile))}</Text>}
        {attendees.map((a, i) => {
          const tag = attendeeTag(a.profile);
          return (
            <View key={a.uid} style={[styles.person, i > 0 && styles.personRule]}>
              {a.photo ? (
                <Image source={{ uri: a.photo }} style={styles.avatar} accessibilityIgnoresInvertColors />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}><Glyph name="paw" size={20} /></View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={1}>{a.name}{a.uid === event.hostUid ? ' (you)' : ''}</Text>
                <Text style={styles.tileSmall} numberOfLines={1}>{factsLine(a.profile)}</Text>
              </View>
              {tag && <Text style={styles.tag} numberOfLines={1}>{tag}</Text>}
              {a.uid !== uid && (
                <Pressable onPress={() => onReport(a)} accessibilityRole="button" accessibilityLabel={`Report or block ${humanName(a.name)}`} style={styles.flag}>
                  <Glyph name="flag" size={16} />
                </Pressable>
              )}
            </View>
          );
        })}
      </View>

      <Pressable
        onPress={() => router.push(`/pack/chat/${event.id}`)}
        accessibilityRole="button"
        accessibilityLabel={`Pack Day chat${latest ? `. ${latestFrom ? `${latestFrom}: ` : ''}${latest.text}` : ''}`}
        style={styles.chat}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.name}>Pack Day chat</Text>
          {latest && <Text style={styles.tileSmall} numberOfLines={1}>{latestFrom ? `${latestFrom}: ` : ''}{latest.text}</Text>}
        </View>
        <Glyph name="chevron-right" size={22} />
      </Pressable>

      {inviting && (
        <InviteMatches
          eventId={event.id}
          uid={uid}
          dogName={event.hostDogName || 'Your dog'}
          title={event.title}
          whenLabel={absoluteWhenLabel(event.localDate, event.localTime)}
          invited={invited}
          onInvited={onInvited}
          emptyNote="No matches to invite yet. Share the flyer instead."
        />
      )}

      <View style={styles.pair}>
        <PinkButton label="Invite more" onPress={() => setInviting(true)} style={styles.half} />
        <PaperButton label="Share flyer" onPress={onShare} style={styles.half} />
      </View>

      {checkin}

      <View style={styles.pair}>
        <PaperButton small label="Add to calendar" onPress={onCalendar} style={styles.half} />
        <PaperButton small label="Cancel Pack Day" icon="close" onPress={onCancel} disabled={busy} style={styles.half} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 14 },
  hero: { overflow: 'hidden', borderRadius: 20, borderWidth: 2, borderColor: colors.ink },
  heroPic: { height: 190, width: '100%' },
  hosting: { position: 'absolute', right: 12, top: 12, borderRadius: 999, backgroundColor: colors.ink, paddingHorizontal: 12, paddingVertical: 4 },
  hostingText: { fontFamily: fonts.black, fontSize: 13, color: colors.cream },
  kicker: { fontFamily: fonts.black, fontSize: 13, color: colors.brownMid },
  title: { fontFamily: fonts.display, fontSize: 34, lineHeight: 37, color: colors.ink },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream, paddingHorizontal: 12, paddingVertical: 10 },
  tileLabel: { fontFamily: fonts.black, fontSize: 11, letterSpacing: 1.1, color: colors.brownMid },
  tileBig: { fontFamily: fonts.display, fontSize: 26, lineHeight: 29, color: colors.ink },
  tileSmall: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 3, marginTop: 4 },
  dot: { width: 11, height: 11, borderRadius: 6, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.cream },
  dotOn: { backgroundColor: colors.ink },
  place: { flex: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  placeName: { fontFamily: fonts.black, fontSize: 15, color: colors.ink },
  hostNote: { marginTop: 4, fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  linkText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink, textDecorationLine: 'underline' },
  going: { borderRadius: 18, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream, paddingHorizontal: 14, paddingVertical: 12, gap: 4 },
  goingTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 6 },
  personRule: { borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.brownMid },
  avatar: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.note },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.black, fontSize: 15, color: colors.ink },
  tag: { maxWidth: '36%', overflow: 'hidden', borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.amber, paddingHorizontal: 10, paddingVertical: 2, fontFamily: fonts.black, fontSize: 11, color: colors.ink },
  flag: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  chat: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.note },
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
