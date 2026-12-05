// Two big buttons, Wag or Growl, with a howl: a first vote or a change to
// yours. Shown inside a Sheet. Mirrors web/components/spots/VoteSheet.tsx.

import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Glyph, Heading, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import { formStyles } from '../neighbarkhood/templates';
import SpotMap from './SpotMap';
import { deleteSpotVote, editSpotVote, voteSpot, type Howl, type PlaceDetails } from '../../lib/spots';
import { placeErrorMessage } from '../../lib/places';
import { HOWL_MAX, HOWL_PROMPT, validateHowl, type Vote } from '../../../shared/spots';
import { sendVoteLabel } from '../../../shared/spotCards';
import { TAG_COLORS } from '../../../shared/postCards';

const VOTES = [
  { value: 'wag', label: 'Wag', icon: 'paw', color: TAG_COLORS.green },
  { value: 'growl', label: 'Growl', icon: 'emoticon-angry-outline', color: TAG_COLORS.red },
] as const;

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
  /** Said above the form, e.g. that the business was already suggested. */
  notice?: string;
  onSaved: () => void;
  onClose: () => void;
}

export default function VoteSheet({ spotId, place, mine, notice, onSaved, onClose }: Props) {
  const [vote, setVote] = useState<Vote | undefined>(mine?.vote);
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
      <View style={styles.votes}>
        {VOTES.map((o) => {
          const on = vote === o.value;
          const color = on ? '#fff' : o.color.text;
          return (
            <Pressable
              key={o.value} accessibilityRole="button" accessibilityLabel={o.label} accessibilityState={{ selected: on }}
              onPress={() => setVote(o.value)}
              style={[styles.vote, { borderColor: o.color.text, backgroundColor: on ? o.color.text : o.color.bg }]}
            >
              <Glyph name={o.icon} size={32} color={color} />
              <Text style={[styles.voteText, { color }]}>{o.label}</Text>
            </Pressable>
          );
        })}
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
      <PinkButton label={sendVoteLabel(vote ?? null)} onPress={() => void save()} busy={saving} disabled={!vote || unchanged} />
      {!!mine && <PaperButton small label="Delete my vote" icon="trash-can-outline" disabled={saving} onPress={() => confirmDeleteVote(spotId, onSaved)} />}
      <PaperButton small label="Close" onPress={onClose} />
    </>
  );
}

const styles = StyleSheet.create({
  votes: { flexDirection: 'row', gap: 12 },
  vote: { flex: 1, minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 3, borderRadius: 16 },
  voteText: { fontFamily: fonts.black, fontSize: 18 },
});
