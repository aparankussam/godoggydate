// mobile/components/PrivacySwitches.tsx
// The privacy switches the website's Profile page has, writing the same
// fields: users/{uid}/private/preferences { showFirstName } (mirrors
// web/components/FirstNameSwitch.tsx) and dogs/{uid} { publicPage } (mirrors
// web/components/PublicPageSwitch.tsx), both on by default; and the owner's
// yes to AI tools, users/{uid}/private/aiConsent (mirrors
// web/components/AiToolsSwitch.tsx), off until they allow it.

import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { colors, fonts } from '../constants/theme';
import { getFirebase } from '../lib/firebase';
import { AI_PROVIDER, ensureAiConsent, readAiConsent, withdrawAiConsent } from '../lib/aiConsent';
import { trackEvent } from '../lib/analytics';

interface Props {
  uid: string;
  dogName: string;
  /** Anything but an explicit false on the dog doc is on. */
  publicPage: boolean;
  /** Re-reads the profile, so shares stop (or start) carrying the page link. */
  onChanged: () => Promise<void>;
}

export default function PrivacySwitches({ uid, dogName, publicPage, onChanged }: Props) {
  // null until the saved choice is read, so the switch never flashes the wrong way.
  const [showName, setShowName] = useState<boolean | null>(null);
  const [ai, setAi] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getDoc(doc(getFirebase().db, 'users', uid, 'private', 'preferences'))
      .then((snap) => { if (active) setShowName(snap.data()?.showFirstName !== false); })
      .catch(() => { /* unknown: the switch stays disabled rather than guess */ });
    readAiConsent()
      .then((allowed) => { if (active) setAi(allowed); })
      .catch(() => { /* unknown: the switch stays disabled rather than guess */ });
    return () => { active = false; };
  }, [uid]);

  async function save(write: () => Promise<void>) {
    setSaving(true);
    try {
      await write();
    } catch (error) {
      console.warn('Could not save privacy setting', error);
      Alert.alert('That didn’t save', 'Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  const toggleName = (next: boolean) => save(async () => {
    await setDoc(doc(getFirebase().db, 'users', uid, 'private', 'preferences'), { showFirstName: next }, { merge: true });
    setShowName(next);
  });

  const togglePage = (next: boolean) => save(async () => {
    await setDoc(doc(getFirebase().db, 'dogs', uid), { publicPage: next }, { merge: true });
    trackEvent('public_page_toggled', { enabled: next });
    await onChanged();
  });

  // On asks the same question the AI tools ask; off deletes the yes.
  const toggleAi = (next: boolean) => save(async () => {
    if (next) {
      setAi(await ensureAiConsent());
    } else {
      await withdrawAiConsent();
      setAi(false);
    }
  });

  const rows = [
    {
      label: 'Show my first name to people I match with',
      help: 'Matches see your first name next to your dog’s, in chat and on playdate cards. It comes from your Google or Apple account name. It is never shown on public pages, in Discover or on Pack Day.',
      value: showName === true,
      disabled: showName === null,
      onChange: toggleName,
    },
    {
      label: 'Public page',
      help: publicPage
        ? `Anyone with the link can see ${dogName}’s card. It isn’t listed in search engines.`
        : `Off. The link to ${dogName}’s page now shows “not found”.`,
      value: publicPage,
      disabled: false,
      onChange: togglePage,
    },
    {
      label: `AI tools with ${AI_PROVIDER}`,
      help: ai
        ? `On. The AI tools (Roast, Texts, Letter, Apology, Review and Fill in from photos) can send ${dogName}’s Pupfile details and photos to ${AI_PROVIDER}. Turn this off any time.`
        : `Off. Nothing goes to ${AI_PROVIDER}. An AI tool asks before it runs.`,
      value: ai === true,
      disabled: ai === null,
      onChange: toggleAi,
    },
  ];

  return (
    <>
      {rows.map((row) => (
        <View key={row.label} style={styles.row}>
          <View style={styles.text}>
            <Text style={styles.label}>{row.label}</Text>
            <Text style={styles.help}>{row.help}</Text>
          </View>
          <Switch
            value={row.value}
            onValueChange={row.onChange}
            disabled={saving || row.disabled}
            trackColor={{ true: colors.ink }}
            accessibilityLabel={row.label}
            accessibilityHint={row.help}
          />
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14,
    backgroundColor: colors.cream, borderRadius: 16, borderWidth: 2, borderColor: colors.ink,
  },
  text: { flex: 1, gap: 2 },
  label: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  help: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 17, color: colors.brownMid },
});
