// Updates now live in My Barks; old links and pushes land there.
// /pack/updates

import { Redirect } from 'expo-router';

export default function UpdatesScreen() {
  return <Redirect href="/(tabs)/pack?view=feed&filter=mine" />;
}
