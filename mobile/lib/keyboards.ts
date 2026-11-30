// mobile/lib/keyboards.ts
// Keyboard types for the boxes that take digits. 'numbers-and-punctuation' is
// iOS-only: on Android React Native ignores it and shows the FULL letter
// keyboard, so a ZIP or date box there invites letters and hides the number
// row behind a long-press. Each constant picks the right pad per platform.

import { useCallback, useEffect, useRef } from 'react';
import { Keyboard, Platform, TextInput, type KeyboardTypeOptions, type ScrollView } from 'react-native';

/**
 * Date boxes (MM/DD/YYYY, MM/YYYY, YYYY). iOS keeps the digits-and-punctuation
 * pad, which has a "/" key. Android gets a plain digit pad, which has none —
 * fine, because maskUsDateInput (shared/dates.ts) places the slashes itself
 * when only digits are typed.
 */
export const DATE_KEYBOARD: KeyboardTypeOptions =
  Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'number-pad';

/**
 * ZIP box. Needs a hyphen for ZIP+4, so Android uses 'numeric' (digits plus a
 * minus/hyphen key) rather than 'number-pad' (digits only); iOS keeps the
 * digits-and-punctuation pad.
 */
export const ZIP_KEYBOARD: KeyboardTypeOptions =
  Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';

/**
 * Keeps a form above the keyboard in a ScrollView with automaticallyAdjustKeyboardInsets.
 * iOS only scrolls the caret into view, so a tall box or a Send button below it stays
 * covered, also when the content grows while the keyboard is up (a reply lands, a
 * multiline box gets a new line). 'end' shows the bottom of the content (a reply box
 * sitting last); 'focused' shows the whole focused box. Spread `scrollProps` on the ScrollView.
 */
export function useKeyboardScroll(mode: 'end' | 'focused') {
  const ref = useRef<ScrollView>(null);
  const offset = useRef(0);
  const keyboardTop = useRef<number | null>(null); // screen y, null while hidden

  const reveal = useCallback(() => {
    const top = keyboardTop.current;
    const view = ref.current;
    if (top === null || !view) return;
    if (mode === 'end') { view.scrollToEnd(); return; }
    TextInput.State.currentlyFocusedInput()?.measureInWindow((_x, y, _w, h) => {
      const hidden = y + h + 16 - top;
      if (hidden > 0) view.scrollTo({ y: offset.current + hidden });
    });
  }, [mode]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => { keyboardTop.current = e.endCoordinates.screenY; reveal(); });
    const hide = Keyboard.addListener('keyboardDidHide', () => { keyboardTop.current = null; });
    return () => { show.remove(); hide.remove(); };
  }, [reveal]);

  const scrollProps = {
    onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => { offset.current = e.nativeEvent.contentOffset.y; },
    scrollEventThrottle: 16,
    onContentSizeChange: reveal,
  };
  return { ref, scrollProps };
}
