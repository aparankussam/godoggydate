// My Barks is a tile on the Neighbarkhood now; old links land on it. /pack/mine

import { Redirect } from 'expo-router';

export default function MineLink() {
  return <Redirect href="/(tabs)/pack?view=feed&filter=mine" />;
}
