// mobile/components/WhereWeGoSection.tsx
// "Add a spot" in Sniff Spots: tag the vet, groomer, daycare, trainer, park or other spot
// you use. One tap, no reviews or stars. A place you add shows
// to neighbors as a New spot, and with a count once 3+ owners use it; who goes
// where stays private (see lib/places.ts).

import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../constants/theme';
import { Heading, Paper, PaperButton, Slip, type } from './pack/kit';
import { placeErrorMessage, tagPlace } from '../lib/places';
import { CONTENT_FILTER_MESSAGE, checkContent } from '../../shared/contentFilter';
import { PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, PLACE_NAME_MAX, SITTER_NAME_HINT, type PlaceCategory } from '../../shared/places';
import { PLACE_ICONS } from '../../shared/placeIcons';

/** Shown wherever a place can be added or "We go here" tapped (tagPlace with shareNew). */
export function spotsSharingCopy(city?: string): string {
  return `Places you add show to neighbors${city ? ` in ${city}` : ''} as a New spot. Once 3 or more owners use one, others see how many. Who goes where stays private.`;
}

/** Asks before a tag is removed, here and from a Sniff Spots row. */
export function confirmRemoveSpot(name: string, onRemove: () => void) {
  Alert.alert(`Remove ${name}?`, 'It stops counting toward this place.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: onRemove },
  ]);
}

export default function WhereWeGoSection({ city, onAdded }: {
  city?: string;
  onAdded: () => void;
}) {
  const [category, setCategory] = useState<PlaceCategory>('vet');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (!checkContent(trimmed).ok) { setError(CONTENT_FILTER_MESSAGE); return; }
    setBusy(true);
    setError(null);
    try {
      await tagPlace({ category, name: trimmed, shareNew: true });
      setName('');
      onAdded();
    } catch (err) {
      setError(placeErrorMessage(err, 'We couldn’t save that. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Heading size={22}>Add a spot</Heading>
      <Text style={type.soft}>{spotsSharingCopy(city)}</Text>
      <Paper>
        <View style={styles.chips}>
          {PLACE_CATEGORY_KEYS.map((key) => (
            <PaperButton
              key={key} small label={PLACE_CATEGORIES[key].label} icon={PLACE_ICONS[key]}
              selected={key === category} onPress={() => setCategory(key)}
            />
          ))}
        </View>
        {category === 'sitter' && <Text style={type.small}>{SITTER_NAME_HINT}</Text>}
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          maxLength={PLACE_NAME_MAX}
          placeholder={category === 'park' ? 'Zilker Park' : category === 'sitter' ? 'Business name' : 'Name, e.g. Dr. Patel'}
          placeholderTextColor={colors.brownLight}
          returnKeyType="done"
          onSubmitEditing={add}
          accessibilityLabel="Place name"
        />
        {error && <Slip tone="error">{error}</Slip>}
        <PaperButton label="We go here" onPress={add} busy={busy} disabled={busy || !name.trim()} />
      </Paper>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  input: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginVertical: 8, fontFamily: fonts.bold, fontSize: 15, color: colors.ink, backgroundColor: '#fff' },
});
