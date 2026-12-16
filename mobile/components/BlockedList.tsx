// mobile/components/BlockedList.tsx
// "Blocked members" in Settings: who you have blocked, by their dog's name, with
// an Unblock for each. Mirrors web/components/BlockedList.tsx. Only YOUR list:
// people who blocked you are never shown. Unblocking deletes
// blocks/{you}/blocked/{them}; the onBlockWrite function removes their mirror.

import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../constants/theme';
import { listBlockedMembers, onBlocksChanged, unblockUser, type BlockedMember } from '../lib/blocks';

export default function BlockedList({ userId }: { userId: string }) {
  const [members, setMembers] = useState<BlockedMember[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMembers(await listBlockedMembers(userId));
      setLoadFailed(false);
    } catch (error) {
      console.warn('Could not load blocked members', error);
      setLoadFailed(true);
    }
  }, [userId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => onBlocksChanged(() => void load()), [load]);

  function confirmUnblock(member: BlockedMember) {
    const who = member.dogName ? `${member.dogName}’s human` : 'this member';
    Alert.alert(`Unblock ${who}?`, 'You’ll see each other again in Discover, Pack Days and the Neighbarkhood. Matches you had stay closed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unblock',
        onPress: async () => {
          setBusyId(member.targetUserId);
          try {
            await unblockUser(userId, member.targetUserId);
          } catch (error) {
            console.warn('Unblock failed', error);
            Alert.alert('Couldn’t unblock', 'Please try again.');
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">Blocked members</Text>
      {loadFailed ? (
        <Pressable onPress={() => void load()} accessibilityRole="button" style={styles.row}>
          <Text style={styles.body}>Couldn’t load your blocked list. Tap to try again.</Text>
        </Pressable>
      ) : members === null ? (
        <ActivityIndicator color={colors.ink} style={styles.row} />
      ) : members.length === 0 ? (
        <Text style={styles.body}>You haven’t blocked anyone.</Text>
      ) : (
        members.map((member) => (
          <View key={member.targetUserId} style={styles.row}>
            <Text style={[styles.body, styles.name]} numberOfLines={1}>
              {member.dogName ? `${member.dogName}’s human` : 'A member who left'}
            </Text>
            <Pressable
              style={styles.unblock}
              accessibilityRole="button"
              accessibilityLabel={`Unblock ${member.dogName ? `${member.dogName}’s human` : 'this member'}`}
              disabled={busyId === member.targetUserId}
              onPress={() => confirmUnblock(member)}
            >
              <Text style={styles.unblockText}>{busyId === member.targetUserId ? 'Unblocking…' : 'Unblock'}</Text>
            </Pressable>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 6, marginBottom: 4 },
  title: { fontFamily: fonts.black, fontSize: 16, color: colors.ink, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 12 },
  body: { fontFamily: fonts.body, fontSize: 14, color: colors.ink },
  name: { flexShrink: 1, fontFamily: fonts.bold },
  unblock: {
    minHeight: 36,
    minWidth: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 999,
    backgroundColor: colors.paper,
  },
  unblockText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink },
});
