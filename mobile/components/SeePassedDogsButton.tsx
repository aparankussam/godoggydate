// mobile/components/SeePassedDogsButton.tsx
// Forgets this person's passes so those dogs return to Discover. Used by the
// empty Discover screen and Settings. Likes, matches and blocks are untouched.

import { useState } from 'react';
import { Alert } from 'react-native';
import { resetPasses } from '../lib/matching';
import { trackEvent } from '../lib/analytics';
import { PaperButton } from './pack/kit';

export default function SeePassedDogsButton({ uid }: { uid: string }) {
  const [busy, setBusy] = useState(false);

  async function handlePress() {
    setBusy(true);
    try {
      const count = await resetPasses(uid);
      trackEvent('passed_dogs_reset', { count });
      if (count === 0) {
        Alert.alert('No passed dogs', 'You haven’t passed on any dogs, so there’s nothing to bring back.');
      } else {
        Alert.alert(
          `${count} passed ${count === 1 ? 'dog' : 'dogs'} came back`,
          'Discover shows them again if they’re still in range.',
        );
      }
    } catch (error) {
      console.warn('Failed to reset passed dogs', error);
      Alert.alert('That didn’t finish', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return <PaperButton label="See passed dogs again" onPress={handlePress} busy={busy} />;
}
