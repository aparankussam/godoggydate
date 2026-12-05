// The Apple map that goes with every business name or address (Apple's license).
// react-native-maps draws with Apple Maps on iPhone.

import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { colors } from '../../constants/theme';
import type { PlaceDetails } from '../../lib/spots';

const mid = (v: number[]) => (Math.max(...v) + Math.min(...v)) / 2;
const span = (v: number[]) => Math.max(0.01, (Math.max(...v) - Math.min(...v)) * 1.4);

export default function SpotMap({ places }: { places: PlaceDetails[] }) {
  const lats = places.map((p) => p.lat);
  const lngs = places.map((p) => p.lng);
  return (
    <View style={styles.frame}>
      <MapView
        // A new set of pins starts the map over, framed on them.
        key={places.map((p) => `${p.lat},${p.lng}`).join('|')}
        style={styles.map}
        initialRegion={places.length > 0
          ? { latitude: mid(lats), longitude: mid(lngs), latitudeDelta: span(lats), longitudeDelta: span(lngs) }
          : undefined}
      >
        {places.map((p, i) => (
          <Marker key={i} coordinate={{ latitude: p.lat, longitude: p.lng }} title={p.name} description={p.address} />
        ))}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 180, borderWidth: 2, borderColor: colors.ink, borderRadius: 16, overflow: 'hidden' },
  map: { flex: 1 },
});
