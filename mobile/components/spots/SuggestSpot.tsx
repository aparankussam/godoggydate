// "Suggest a vet": search Apple Maps listings, pick one, send its Place ID.
// Shown inside a Sheet. Nothing typed or picked here is stored or logged.

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { colors } from '../../constants/theme';
import { Heading, Paper, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import { formStyles } from '../neighbarkhood/templates';
import SpotMap from './SpotMap';
import { resolve, suggest, type PlaceSuggestion, type ResolvedPlace } from '../../modules/apple-place-search';
import { suggestSpot, type PlaceDetails } from '../../lib/spots';
import { placeErrorMessage } from '../../lib/places';
import { PLACE_CATEGORIES, SITTER_NAME_HINT, type PlaceCategory } from '../../../shared/places';

/** The module's own sentences are shown as they are; MapKit's raw errors aren't. */
function searchError(e: unknown): string {
  const message = e instanceof Error ? e.message : '';
  return /latest iPhone app|Search again/.test(message) ? message : 'Apple Maps search didn’t answer. Check your connection and try again.';
}

interface Props {
  category: PlaceCategory;
  /** "Austin, TX", to search nearby first. */
  near: string;
  onSuggested: (result: { spotId: string; exists: boolean }, place: PlaceDetails) => void;
  onClose: () => void;
}

export default function SuggestSpot({ category, near, onSuggested, onClose }: Props) {
  const noun = PLACE_CATEGORIES[category].noun;
  const [text, setText] = useState('');
  const [rows, setRows] = useState<PlaceSuggestion[] | null>(null);
  const [picked, setPicked] = useState<ResolvedPlace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const busyRef = useRef(false); // state alone lets a same-frame double tap through

  useEffect(() => {
    const run = ++latest.current;
    setRows(null);
    if (text.trim().length < 2) return undefined;
    const timer = setTimeout(() => {
      suggest(text.trim(), near)
        .then((found) => { if (run === latest.current) { setRows(found); setError(null); } })
        .catch((e) => { if (run === latest.current) setError(searchError(e)); });
    }, 350);
    return () => clearTimeout(timer);
  }, [text, near]);

  async function pick(token: string) {
    setError(null);
    setBusy(true);
    try {
      setPicked(await resolve(token));
    } catch (e) {
      setError(searchError(e));
    }
    setBusy(false);
  }

  async function send() {
    if (!picked || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const place = { name: picked.name, address: picked.address, lat: picked.lat, lng: picked.lng };
    try {
      // Devices without a Place ID send the listing for the server to look up and discard.
      const result = await suggestSpot(picked.placeId
        ? { category, placeId: picked.placeId }
        : { category, query: { ...place, name: place.name.slice(0, 200), address: place.address.slice(0, 400) } });
      onSuggested(result, place);
    } catch (e) {
      setError(placeErrorMessage(e, 'We couldn’t check that with Apple Maps. Try again.'));
    }
    busyRef.current = false;
    setBusy(false);
  }

  return (
    <>
      <Heading size={24}>Suggest a {noun}</Heading>
      <SpotMap places={picked ? [picked] : []} />
      {category === 'sitter' && <Text style={type.small}>{SITTER_NAME_HINT}</Text>}
      {picked ? (
        <>
          <Paper>
            <Text style={type.strong}>{picked.name}</Text>
            <Text style={type.soft}>{picked.address}</Text>
          </Paper>
          <PinkButton label={`Suggest this ${noun}`} onPress={() => void send()} busy={busy} />
          <PaperButton small label="Pick a different one" disabled={busy} onPress={() => { setPicked(null); setError(null); }} />
        </>
      ) : (
        <>
          <TextInput
            style={formStyles.input} value={text} onChangeText={setText} autoCorrect={false} autoFocus
            placeholder="Business name" placeholderTextColor={colors.brownMid} accessibilityLabel={`Name of the ${noun}`}
          />
          {busy && <ActivityIndicator color={colors.ink} />}
          {rows?.map((row) => (
            <Pressable key={row.token} onPress={() => void pick(row.token)} disabled={busy} accessibilityRole="button" style={styles.row}>
              <Text style={type.strong}>{row.title}</Text>
              <Text style={type.small}>{row.subtitle}</Text>
            </Pressable>
          ))}
          {rows?.length === 0 && <Slip tone="info">No Apple Maps listing matches. Only listed businesses can be added.</Slip>}
        </>
      )}
      {error && <Slip tone="error">{error}</Slip>}
      <PaperButton small label="Close" onPress={onClose} />
    </>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, justifyContent: 'center', padding: 10, borderWidth: 2, borderColor: colors.ink, borderRadius: 12, backgroundColor: colors.cream },
});
