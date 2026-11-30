// mobile/components/WhereWeGoSection.tsx
// "Add a spot" in Sniff Spots: tag the vet, groomer, daycare, trainer or park
// you use, and see your tags. One tap, no reviews or stars. A place you add shows
// to neighbors as a New spot, and with a count once 3+ owners use it; who goes
// where stays private (see lib/places.ts).

import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../constants/theme';
import { Heading, Paper, PaperButton, Slip, type } from './pack/kit';
import { listMyPlaceTags, placeErrorMessage, removePlaceTag, tagPlace, type MyPlaceTag } from '../lib/places';
import { CONTENT_FILTER_MESSAGE, checkContent } from '../../shared/contentFilter';
import { nearbyLine, PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, PLACE_NAME_MAX, type PlaceCategory } from '../../shared/places';
import { MaterialCommunityIcons } from '@expo/vector-icons';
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

export default function WhereWeGoSection({ uid, city, onChanged, refreshOn }: {
  uid: string; city?: string;
  /** After a tag is added or removed. */
  onChanged?: () => void;
  /** A new value reads the tags again: they changed elsewhere on the screen. */
  refreshOn?: unknown;
}) {
  const [tags, setTags] = useState<MyPlaceTag[] | null>(null);
  const [category, setCategory] = useState<PlaceCategory>('vet');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    listMyPlaceTags(uid).then(setTags).catch(() => setTags([]));
  }, [uid]);
  useEffect(load, [load, refreshOn]);

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (!checkContent(trimmed).ok) { setError(CONTENT_FILTER_MESSAGE); return; }
    setBusy(true);
    setError(null);
    try {
      await tagPlace({ category, name: trimmed, shareNew: true });
      setName('');
      load();
      onChanged?.();
    } catch (err) {
      setError(placeErrorMessage(err, 'We couldn’t save that. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  function remove(tag: MyPlaceTag) {
    confirmRemoveSpot(tag.name, () => {
      removePlaceTag(uid, tag.placeId).then(() => { load(); onChanged?.(); })
        .catch(() => Alert.alert('Couldn’t remove it', 'Please try again.'));
    });
  }

  return (
    <View style={styles.wrap}>
      <Heading size={22}>Your spots</Heading>
      <Text style={type.soft}>{spotsSharingCopy(city)}</Text>
      <Paper>
        {tags?.map((tag) => (
          <View key={tag.placeId} style={styles.tagRow}>
            <View style={{ flex: 1 }}>
              <Text style={type.strong}><MaterialCommunityIcons name={PLACE_ICONS[tag.category]} size={16} color={colors.ink} /> {tag.name}</Text>
              <Text style={type.small}>{nearbyLine(tag.ownerCount, 'this place') ?? PLACE_CATEGORIES[tag.category].label}</Text>
            </View>
            <Pressable onPress={() => remove(tag)} accessibilityRole="button" accessibilityLabel={`Remove ${tag.name}`} style={styles.removeTap}>
              <Text style={styles.remove}>Remove</Text>
            </Pressable>
          </View>
        ))}
        {tags?.length === 0 && <Text style={type.small}>Nothing tagged yet.</Text>}

        <View style={styles.chips}>
          {PLACE_CATEGORY_KEYS.map((key) => (
            <PaperButton
              key={key} small label={PLACE_CATEGORIES[key].label} icon={PLACE_ICONS[key]}
              selected={key === category} onPress={() => setCategory(key)}
            />
          ))}
        </View>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          maxLength={PLACE_NAME_MAX}
          placeholder={category === 'park' ? 'Zilker Park' : 'Name, e.g. Dr. Patel'}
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
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  removeTap: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  remove: { fontFamily: fonts.black, fontSize: 13, color: colors.rose },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  input: { borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginVertical: 8, fontFamily: fonts.bold, fontSize: 15, color: colors.ink, backgroundColor: '#fff' },
});
