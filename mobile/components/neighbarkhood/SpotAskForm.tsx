// Ask neighbors for a Sniff Spot: a category and an optional detail. It has a
// lighter gate than other posts (askPlaceRec), so the server's answer is shown as is.

import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { colors } from '../../constants/theme';
import { Heading, Label, Paper, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import { formStyles } from './templates';
import { askPlaceRec, placeErrorMessage } from '../../lib/places';
import { PLACE_CATEGORIES, PLACE_CATEGORY_KEYS, type PlaceCategory } from '../../../shared/places';
import { PLACE_ICONS } from '../../../shared/placeIcons';

const DETAIL_MAX = 200;

interface Props {
  /** Picked to start with. */
  category?: PlaceCategory;
  onAsked: () => void;
  onCancel: () => void;
}

export default function SpotAskForm({ category: initial, onAsked, onCancel }: Props) {
  const [category, setCategory] = useState<PlaceCategory | null>(initial ?? null);
  const [detail, setDetail] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    if (!category) { setError('Pick a category.'); return; }
    setAsking(true);
    setError(null);
    try {
      await askPlaceRec(category, detail);
    } catch (err) {
      setError(placeErrorMessage(err, 'We couldn’t send that. Please try again.'));
      setAsking(false);
      return;
    }
    setAsking(false);
    onAsked();
  }

  return (
    <Paper style={formStyles.form}>
      <Heading size={20}>Ask neighbors for a spot</Heading>
      <View style={formStyles.chips}>
        {PLACE_CATEGORY_KEYS.map((k) => (
          <PaperButton
            key={k} small label={PLACE_CATEGORIES[k].label} icon={PLACE_ICONS[k]}
            selected={category === k} onPress={() => setCategory(k)}
          />
        ))}
      </View>
      <Label>Anything to add? (optional)</Label>
      <TextInput
        style={[formStyles.input, formStyles.multiline]} value={detail} onChangeText={setDetail} multiline
        maxLength={DETAIL_MAX} placeholderTextColor={colors.brownMid} accessibilityLabel="Anything to add? (optional)"
      />
      <Text style={type.soft}>Neighbors who use one get a nudge. You won’t see who.</Text>
      {error && <Slip tone="error"><Text style={type.body}>{error}</Text></Slip>}
      <PinkButton label="Ask" onPress={() => void ask()} busy={asking} />
      <PaperButton small label="Cancel" onPress={onCancel} />
    </Paper>
  );
}
