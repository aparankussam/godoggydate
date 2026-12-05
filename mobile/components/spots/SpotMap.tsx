// The Apple map that goes with a business name or address. Locked unless
// `movable`: no drag, zoom or rotate, so the page scrolls past it.
// react-native-maps draws with Apple Maps on iPhone.
// Mirrors web/components/spots/SpotMap.tsx.

import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { colors, fonts } from '../../constants/theme';
import type { PlaceDetails } from '../../lib/spots';
import { nearestIndex } from '../../../shared/spotCards';

const mid = (v: number[]) => (Math.max(...v) + Math.min(...v)) / 2;
const span = (v: number[]) => Math.max(0.01, (Math.max(...v) - Math.min(...v)) * 1.4);

interface Props {
  places: PlaceDetails[];
  /** The number on each pin, in the order of `places`. */
  ranks?: number[];
  movable?: boolean;
  /** A tap on a pin, or on the map nearest one. */
  onOpen?: (index: number) => void;
}

export default function SpotMap({ places, ranks, movable = false, onOpen }: Props) {
  const lats = places.map((p) => p.lat);
  const lngs = places.map((p) => p.lng);

  function openNearest(at: { latitude: number; longitude: number }) {
    // A degree of longitude is shorter than one of latitude away from the equator.
    const shrink = Math.cos((at.latitude * Math.PI) / 180);
    const index = nearestIndex(places.map((p) => ({ x: p.lng * shrink, y: p.lat })), { x: at.longitude * shrink, y: at.latitude });
    if (index >= 0) onOpen?.(index);
  }

  return (
    <View style={[styles.frame, movable && styles.tall]}>
      <MapView
        // A new set of pins starts the map over, framed on them.
        key={places.map((p, i) => `${p.lat},${p.lng},${ranks?.[i] ?? ''}`).join('|')}
        style={styles.map}
        initialRegion={places.length > 0
          ? { latitude: mid(lats), longitude: mid(lngs), latitudeDelta: span(lats), longitudeDelta: span(lngs) }
          : undefined}
        scrollEnabled={movable} zoomEnabled={movable} rotateEnabled={movable} pitchEnabled={movable}
        onPress={onOpen ? (e) => { if (e.nativeEvent.action !== 'marker-press') openNearest(e.nativeEvent.coordinate); } : undefined}
      >
        {places.map((p, i) => (
          <Marker
            key={i} coordinate={{ latitude: p.lat, longitude: p.lng }}
            // A tappable pin opens the place; a callout would only cover it.
            title={onOpen ? undefined : p.name} description={onOpen ? undefined : p.address}
            onPress={onOpen ? () => onOpen(i) : undefined}
            accessibilityLabel={ranks ? `Number ${ranks[i]}, ${p.name}` : p.name}
          >
            {ranks ? <View style={styles.pin}><Text style={styles.rank} allowFontScaling={false}>{ranks[i]}</Text></View> : null}
          </Marker>
        ))}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 180, borderWidth: 2, borderColor: colors.ink, borderRadius: 16, overflow: 'hidden' },
  tall: { height: 300 },
  map: { flex: 1 },
  pin: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#fff', backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  rank: { fontFamily: fonts.black, fontSize: 14, color: colors.cream },
});
