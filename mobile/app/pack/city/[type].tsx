// Old category links: the Pack tab's Neighbarkhood with that tile selected, or
// the Sniff Spots view. /pack/city/{PostTemplate | 'all'}.

import { Redirect, useLocalSearchParams } from 'expo-router';
import { GRID_ORDER } from '../../../../shared/cityFeed';

export default function CityCategoryLink() {
  const params = useLocalSearchParams<{ type?: string | string[] }>();
  const raw = (Array.isArray(params.type) ? params.type[0] : params.type) ?? '';
  if (raw === 'recommend') return <Redirect href="/(tabs)/pack?view=spots" />;
  // The type arrives from links, so anything unknown opens the feed as it was.
  const filter = GRID_ORDER.find((f) => f === raw);
  return <Redirect href={filter ? `/(tabs)/pack?view=feed&filter=${filter}` : '/(tabs)/pack?view=feed'} />;
}
