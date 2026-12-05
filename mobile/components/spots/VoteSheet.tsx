// Cast or change a vote, with its howl. Shown inside a Sheet.

import { useRef, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { colors } from '../../constants/theme';
import { Heading, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import { formStyles } from '../neighbarkhood/templates';
import SpotMap from './SpotMap';
import { deleteSpotVote, editSpotVote, voteSpot, type Howl, type PlaceDetails } from '../../lib/spots';
import { placeErrorMessage } from '../../lib/places';
import { HOWL_MAX, HOWL_PROMPT, validateHowl, type Vote } from '../../../shared/spots';

export function confirmDeleteVote(spotId: string, onDone: () => void) {
  Alert.alert('Delete your vote?', 'Your howl, its edits and its replies go with it.', [
    { text: 'Keep it', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: () => void deleteSpotVote({ spotId }).then(onDone)
        .catch((e) => Alert.alert('That didn’t go through', placeErrorMessage(e, 'Please try again.'))),
    },
  ]);
}

interface Props {
  spotId: string;
  /** Missing while Apple has no details for it. */
  place?: PlaceDetails;
  /** This member's vote here, if any: saving then adds an edit. */
  mine?: Howl;
  vote?: Vote;
  /** Said above the form, e.g. that the business was already suggested. */
  notice?: string;
  onSaved: () => void;
  onClose: () => void;
}

export default function VoteSheet({ spotId, place, mine, vote: preset, notice, onSaved, onClose }: Props) {
  const [vote, setVote] = useState<Vote | undefined>(preset ?? mine?.vote);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false); // state alone lets a same-frame double tap through
  const unchanged = !!mine && vote === mine.vote && !text.trim();

  async function save() {
    if (!vote || savingRef.current) return;
    const checked = validateHowl(text, HOWL_MAX);
    if (!checked.ok) { setError(checked.message); return; }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      if (mine) await editSpotVote({ spotId, vote, text: checked.value });
      else await voteSpot({ spotId, vote, howl: checked.value });
      onSaved();
    } catch (e) {
      setError(placeErrorMessage(e, 'We couldn’t save your vote. Check your connection and try again.'));
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      {!!notice && <Slip tone="amber">{notice}</Slip>}
      <Heading size={24}>{place?.name ?? 'Details unavailable'}</Heading>
      {place && <Text style={type.soft}>{place.address}</Text>}
      {place && <SpotMap places={[place]} />}
      {!mine && <Slip tone="info">Votes and howls are public to signed-in neighbors, with your dog’s name and photo.</Slip>}
      <View style={formStyles.chips}>
        <PaperButton small label="Wag" icon="thumb-up-outline" selected={vote === 'wag'} onPress={() => setVote('wag')} />
        <PaperButton small label="Growl" icon="thumb-down-outline" selected={vote === 'growl'} onPress={() => setVote('growl')} />
      </View>
      <Text style={type.strong}>{HOWL_PROMPT}</Text>
      {!!mine && (!!mine.howl || mine.edits.length > 0) && (
        <Text style={type.small}>Your howl stays as written. This is added below it as an edit.</Text>
      )}
      <TextInput
        style={[formStyles.input, formStyles.multiline]} value={text} onChangeText={setText} multiline maxLength={HOWL_MAX}
        placeholder="Optional" placeholderTextColor={colors.brownMid} accessibilityLabel={HOWL_PROMPT}
      />
      {error && <Slip tone="error">{error}</Slip>}
      <PinkButton label={mine ? 'Save change' : 'Cast my vote'} onPress={() => void save()} busy={saving} disabled={!vote || unchanged} />
      {!!mine && <PaperButton small label="Delete my vote" icon="trash-can-outline" disabled={saving} onPress={() => confirmDeleteVote(spotId, onSaved)} />}
      <PaperButton small label="Close" onPress={onClose} />
    </>
  );
}
