// mobile/components/packHost/HostBottomBar.tsx
// The pinned bar under every host step: a two-line summary (or an error) and the main button.
// Place it below the ScrollView inside the KeyboardAvoidingView so it rides above keyboard and home indicator.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';

interface Props {
  top: string;
  bottom?: string;
  error?: string | null;
  label: string;
  onPress: () => void;
  /** Looks switched off but still answers a tap, so the host learns what is missing. */
  looksOff?: boolean;
  busy?: boolean;
}

export default function HostBottomBar({ top, bottom, error, label, onPress, looksOff, busy }: Props) {
  const off = looksOff || busy;
  return (
    <View style={styles.bar}>
      <View style={styles.text} accessibilityLiveRegion="polite">
        {error ? (
          <Text style={styles.error} accessibilityRole="alert">{error}</Text>
        ) : (
          <>
            <Text style={styles.top} numberOfLines={1}>{top}</Text>
            {bottom ? <Text style={styles.bottom} numberOfLines={1}>{bottom}</Text> : null}
          </>
        )}
      </View>
      <Pressable
        onPress={onPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={busy ? 'Posting' : label}
        accessibilityState={{ disabled: !!off, busy: !!busy }}
        style={({ pressed }) => [styles.btn, off ? styles.btnOff : styles.btnOn, pressed && { opacity: 0.85 }]}
      >
        <Text style={styles.btnText}>{busy ? 'Posting…' : label}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.cream, borderTopWidth: 2, borderColor: colors.ink },
  text: { flex: 1, minWidth: 0 },
  top: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  bottom: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid },
  error: { fontFamily: fonts.black, fontSize: 14, lineHeight: 19, color: colors.danger },
  btn: { minHeight: 52, minWidth: 110, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 16, borderWidth: 2, borderColor: colors.ink },
  btnOn: { backgroundColor: colors.primary, borderBottomWidth: 5 },
  btnOff: { backgroundColor: colors.creamDark, opacity: 0.7 },
  btnText: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
});
