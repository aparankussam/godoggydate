// The way to My Barks, with the number of new lines waiting there; none at zero.
// Sits in the Neighbarkhood header and, once the grid scrolls away, its collapsed bar.

import { router } from 'expo-router';
import { PaperButton } from '../pack/kit';

export default function MyBarksButton({ count }: { count: number }) {
  return (
    <PaperButton
      small maxTextScale={1.4} label={count > 0 ? `My Barks ${count}` : 'My Barks'}
      accessibilityLabel={count > 0 ? `My Barks, ${count} new` : 'My Barks'}
      onPress={() => router.push('/pack/mine')}
    />
  );
}
