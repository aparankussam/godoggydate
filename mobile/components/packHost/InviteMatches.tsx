// mobile/components/packHost/InviteMatches.tsx
// "Invite dogs {dog} already likes": up to three matches with an open chat. Each
// Invite posts the Pack Day link into that match's chat. One send per match.
// Mirrors web/components/packHost/InviteMatches.tsx.

import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { fetchInvitableMatches, sendPackDayInvite } from '../../lib/packDayInvite';
import type { InvitableMatch } from '../../lib/packDayInvite';
import { packDayUrl } from '../../lib/packDay';
import { packDayInviteText } from '../../../shared/packDayPlans';

type RowState = 'sending' | 'sent' | 'failed';

interface Props {
  eventId: string;
  uid: string;
  dogName: string;
  title: string;
  whenLabel: string;
  /** Host view: say so when there is nobody to invite instead of hiding the card. */
  emptyNote?: string;
  /** Matches already invited (held by the Pack Day screen so it survives screen changes). */
  invited: ReadonlySet<string>;
  onInvited: (matchId: string) => void;
}

export default function InviteMatches({ eventId, uid, dogName, title, whenLabel, emptyNote, invited, onInvited }: Props) {
  const [matches, setMatches] = useState<InvitableMatch[] | null>(null);
  const [state, setState] = useState<Record<string, RowState>>({});
  const started = useRef(new Set<string>());

  useEffect(() => {
    let alive = true;
    void fetchInvitableMatches(uid).then((m) => alive && setMatches(m));
    return () => { alive = false; };
  }, [uid]);

  async function invite(m: InvitableMatch) {
    if (invited.has(m.matchId) || started.current.has(m.matchId)) return;
    started.current.add(m.matchId);
    setState((s) => ({ ...s, [m.matchId]: 'sending' }));
    try {
      await sendPackDayInvite({ matchId: m.matchId, uid, text: packDayInviteText({ dogName, title, whenLabel, url: packDayUrl(eventId) }) });
      onInvited(m.matchId);
      setState((s) => ({ ...s, [m.matchId]: 'sent' }));
    } catch {
      started.current.delete(m.matchId); // a failed send may be retried
      setState((s) => ({ ...s, [m.matchId]: 'failed' }));
    }
  }

  if (matches === null) return null;
  if (matches.length === 0) return emptyNote ? <Text style={styles.empty}>{emptyNote}</Text> : null;

  return (
    <View style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">Invite dogs {dogName} already likes</Text>
      {matches.map((m) => {
        const s = state[m.matchId] ?? (invited.has(m.matchId) ? 'sent' : undefined);
        return (
          <View key={m.matchId} style={styles.row}>
            {m.photo ? (
              <Image source={{ uri: m.photo }} style={styles.avatar} accessibilityIgnoresInvertColors />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={styles.initials}>{m.dogName.slice(0, 2)}</Text>
              </View>
            )}
            <View style={styles.nameBox}>
              <Text style={styles.name} numberOfLines={1}>{m.dogName}</Text>
              {s === 'failed' && <Text style={styles.failed} accessibilityRole="alert">Couldn’t send. Try again.</Text>}
            </View>
            <Pressable
              onPress={() => void invite(m)}
              disabled={s === 'sending' || s === 'sent'}
              accessibilityRole="button"
              accessibilityLabel={s === 'sent' ? `${m.dogName} invited` : `Invite ${m.dogName}`}
              accessibilityState={{ disabled: s === 'sending' || s === 'sent', busy: s === 'sending' }}
              style={[styles.btn, s === 'sent' && styles.btnSent, s === 'sending' && { opacity: 0.6 }]}
            >
              <Text style={[styles.btnText, s === 'sent' && { color: colors.cream }]}>
                {s === 'sent' ? 'Invited ✓' : s === 'sending' ? 'Sending…' : s === 'failed' ? 'Retry' : 'Invite'}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 14, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream },
  heading: { fontFamily: fonts.black, fontSize: 15, color: colors.ink },
  empty: { fontFamily: fonts.black, fontSize: 14, color: colors.brownMid },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.note },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: fonts.display, fontSize: 16, color: colors.ink },
  nameBox: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.black, fontSize: 15, color: colors.ink },
  failed: { fontFamily: fonts.black, fontSize: 12, color: '#B91C1C' },
  btn: { minHeight: 44, minWidth: 96, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.white },
  btnSent: { backgroundColor: colors.ink },
  btnText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
});
