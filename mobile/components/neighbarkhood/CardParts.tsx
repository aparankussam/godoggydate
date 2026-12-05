// The pieces every bark, reply and howl card is built from: the dog's photo, the
// colored tag, the icon buttons under the message and "⋯".
// Mirrors web/components/neighbarkhood/CardParts.tsx.

import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { TAG_COLORS, type TagTone } from '../../../shared/postCards';
import { Glyph, type GlyphName } from '../pack/kit';

export function ago(ms: number): string {
  const mins = Math.max(1, Math.round((Date.now() - ms) / 60000));
  if (mins < 60) return `${mins}m ago`;
  return mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
}

export function Avatar({ src, name, size }: { src?: string | null; name: string; size: 40 | 28 }) {
  const inner = { width: size - 4, height: size - 4, borderRadius: size / 2 };
  // Sized outright: in a row it would otherwise stretch to its neighbor's height.
  return (
    <View style={[styles.ring, { width: size + 4, height: size + 4, borderRadius: size }]}>
      <View style={styles.gap}>
        {src ? (
          <Image source={{ uri: src }} style={inner} accessibilityLabel={`Photo of ${name}`} />
        ) : (
          <View style={[inner, styles.blank]}><Glyph name="paw" size={size / 2} /></View>
        )}
      </View>
    </View>
  );
}

export function Tag({ tone, label, icon }: { tone: TagTone | 'green'; label: string; icon?: GlyphName }) {
  const { bg, text } = TAG_COLORS[tone];
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      {!!icon && <Glyph name={icon} size={13} color={text} />}
      <Text style={[styles.tagText, { color: text }]}>{label}</Text>
    </View>
  );
}

export function IconAction({ icon, label, count, pressed, expanded, disabled, onPress }: {
  icon: GlyphName; label: string; count?: number | null; pressed?: boolean; expanded?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const color = pressed ? colors.rose : colors.ink;
  return (
    <Pressable
      onPress={onPress} disabled={disabled} style={[styles.action, disabled && styles.off]}
      accessibilityRole="button" accessibilityLabel={count ? `${label}, ${count}` : label}
      accessibilityState={{ selected: pressed, expanded, disabled }}
    >
      <Glyph name={icon} size={22} color={color} />
      {!!count && <Text style={[styles.count, { color }]}>{count}</Text>}
    </Pressable>
  );
}

/** "⋯", pushed to the end of its row. */
export function MoreButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.action, styles.more]} accessibilityRole="button" accessibilityLabel={label}>
      <Glyph name="dots-horizontal" size={22} />
    </Pressable>
  );
}

/** Bark, reply and howl text: regular weight, so it stands apart from the bold name. */
export const message = { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink } as const;

const styles = StyleSheet.create({
  ring: { borderWidth: 2, borderColor: colors.primary },
  gap: { borderWidth: 2, borderColor: '#fff', borderRadius: 999 },
  blank: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cream },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  tagText: { fontFamily: fonts.black, fontSize: 12 },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 44, minHeight: 44, paddingHorizontal: 8 },
  off: { opacity: 0.6 },
  count: { fontFamily: fonts.black, fontSize: 14 },
  more: { marginLeft: 'auto' },
});
