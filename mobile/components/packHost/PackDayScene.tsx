// mobile/components/packHost/PackDayScene.tsx
// A drawn picture per Pack Day format, for when there is no photo. Layered Views (no SVG package).

import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import type { PackDayFormat } from '../../../shared/packDay';

const SCENES: Record<PackDayFormat, { sky: string; sun: string; ground: string; sunSide: 'left' | 'right' }> = {
  'slow-walk': { sky: '#4A3F6E', sun: '#FFC56B', ground: '#2A1F4A', sunSide: 'right' },
  'small-dog': { sky: '#DCEEFB', sun: '#FFC56B', ground: '#9FD7A4', sunSide: 'right' },
  'pack-walk': { sky: '#8FC9F2', sun: '#FFC56B', ground: '#9FD7A4', sunSide: 'left' },
};

export default function PackDayScene({ format, style }: { format: PackDayFormat; style?: StyleProp<ViewStyle> }) {
  const s = SCENES[format];
  const dusk = format === 'slow-walk';
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.box, { backgroundColor: s.sky }, style]}>
      <View style={[styles.sun, { backgroundColor: s.sun }, s.sunSide === 'left' ? { left: '12%' } : { right: '14%' }]} />
      {/* A second circle in the sky colour bites the sun into a moon. */}
      {dusk && <View style={[styles.bite, { backgroundColor: s.sky }]} />}
      <View style={[styles.hill, { backgroundColor: s.ground }]} />
      {format === 'small-dog' && <View style={styles.dog} />}
      {dusk && <View style={styles.tree} />}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  sun: { position: 'absolute', top: '12%', width: '26%', aspectRatio: 1, borderRadius: 999 },
  bite: { position: 'absolute', top: '6%', right: '24%', width: '24%', aspectRatio: 1, borderRadius: 999 },
  hill: { position: 'absolute', left: '-20%', right: '-20%', top: '62%', height: '90%', borderRadius: 999 },
  dog: { position: 'absolute', left: '34%', top: '70%', width: '30%', height: '16%', borderRadius: 999, backgroundColor: '#FF5C8D' },
  tree: { position: 'absolute', left: '70%', top: '50%', width: '14%', height: '26%', borderRadius: 4, backgroundColor: '#1E9E75' },
});
