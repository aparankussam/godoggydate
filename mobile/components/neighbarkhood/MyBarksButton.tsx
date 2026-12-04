// The way back to My Barks once the grid has scrolled away, with the number of
// new lines waiting there; none at zero.

import { PaperButton } from '../pack/kit';

export default function MyBarksButton({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <PaperButton
      small maxTextScale={1.4} label={count > 0 ? `My Barks ${count}` : 'My Barks'}
      accessibilityLabel={count > 0 ? `My Barks, ${count} new` : 'My Barks'}
      onPress={onPress}
    />
  );
}
