// The Neighbarkhood post form. Posts use fixed templates (no open forum) and
// expire on their own. Without a template it first asks what kind of post this
// is, with the way into the lost-dog flow. Rules live in shared/cityFeed.ts.

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts } from '../../constants/theme';
import { Heading, Paper, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import LostDogButton from '../LostDogButton';
import SirenIcon from '../SirenIcon';
import { TEMPLATE_GLYPHS, TEMPLATE_ORDER } from './templates';
import { createCityPost, loadLostAlerts, type CityLostAlert } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { useSession } from '../../lib/session';
import { CITY_FEED_LIMITS, POST_TEMPLATES } from '../../../shared/cityFeed';
import type { PostTemplate, RecommendCategory } from '../../../shared/cityFeed';
import { PLACE_CATEGORIES, PLACE_CATEGORY_KEYS } from '../../../shared/places';
import { PLACE_ICONS } from '../../../shared/placeIcons';

interface Props {
  /** The kind of post; without it the member chooses first. */
  template?: PostTemplate;
  onPosted: () => void;
  onCancel: () => void;
}

export default function Composer({ template: fixed, onPosted, onCancel }: Props) {
  const { user, profile } = useSession();
  const uid = user?.uid;
  const city = profile?.city?.trim();
  const [chosen, setChosen] = useState<PostTemplate | null>(null);
  const template = fixed ?? chosen;
  const [text, setText] = useState('');
  const [place, setPlace] = useState('');
  const [category, setCategory] = useState<RecommendCategory | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [lost, setLost] = useState<CityLostAlert[]>([]);

  // A found dog may already have a family looking: show their alerts first.
  useEffect(() => {
    if (template !== 'found_dog' || !uid || !city) return undefined;
    let active = true;
    void getBlockedUserIds(uid)
      .then((blocked) => loadLostAlerts(city, blocked))
      .then((alerts) => { if (active) setLost(alerts.filter((a) => a.data.status !== 'found')); });
    return () => { active = false; };
  }, [template, uid, city]);

  async function submit() {
    if (!template) return;
    setPosting(true);
    setPostError(null);
    const err = await createCityPost({ template, text, place, category: category ?? undefined });
    setPosting(false);
    if (err) { setPostError(err); return; }
    onPosted();
  }

  if (!template) {
    return (
      <Paper style={styles.composer}>
        <Heading size={20}>What’s your bark about?</Heading>
        {TEMPLATE_ORDER.map((k) => (
          <PaperButton key={k} small label={POST_TEMPLATES[k].label} icon={TEMPLATE_GLYPHS[k]} onPress={() => setChosen(k)} />
        ))}
        {user && <LostDogButton uid={user.uid} dogName={profile?.name?.trim() || 'Your dog'} />}
        <PaperButton small label="Cancel" onPress={onCancel} />
      </Paper>
    );
  }

  return (
    <Paper style={styles.composer}>
      <Heading size={20}>{POST_TEMPLATES[template].label}</Heading>
      <Text style={type.soft}>{POST_TEMPLATES[template].prompt}</Text>
      {template === 'found_dog' && lost.length > 0 && (
        <Slip tone="amber">
          <Text style={type.body}>Is it one of these lost dogs? Tap one to tell the family:</Text>
          {lost.map((a) => (
            <Pressable key={a.id} style={styles.lostRow} onPress={() => router.push({ pathname: '/lost/[id]', params: { id: a.id } })} accessibilityRole="link">
              <SirenIcon size={15} color={colors.danger} />
              <Text style={styles.lostLink}>{String(a.data.dogName ?? 'A dog')}{a.data.lastSeen ? `, last seen ${String(a.data.lastSeen)}` : ''}</Text>
            </Pressable>
          ))}
        </Slip>
      )}
      {template === 'recommend' && (
        <View style={styles.categoryRow}>
          {PLACE_CATEGORY_KEYS.map((k) => (
            <PaperButton
              key={k} small label={PLACE_CATEGORIES[k].label} icon={PLACE_ICONS[k]}
              selected={category === k} onPress={() => setCategory(category === k ? null : k)}
            />
          ))}
        </View>
      )}
      <TextInput
        style={[styles.input, styles.multiline]} value={text} onChangeText={setText} multiline
        maxLength={CITY_FEED_LIMITS.maxTextLength} placeholder="Keep it short and friendly"
        accessibilityLabel="Post text"
      />
      <TextInput
        style={styles.input} value={place} onChangeText={setPlace} maxLength={CITY_FEED_LIMITS.maxPlaceLength}
        placeholder={POST_TEMPLATES[template].placeRequired ? 'Where? (required)' : 'Where? (optional)'}
        accessibilityLabel="Place"
      />
      {postError && <Slip tone="error"><Text style={type.body}>{postError}</Text></Slip>}
      <PinkButton label="Post" onPress={submit} busy={posting} disabled={!text.trim()} />
      <PaperButton small label="Cancel" onPress={onCancel} />
    </Paper>
  );
}

const styles = StyleSheet.create({
  composer: { gap: 10, marginBottom: 18 },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: {
    borderWidth: 2, borderColor: colors.ink, borderRadius: 12, backgroundColor: colors.cream,
    paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.bold, fontSize: 15, color: colors.ink,
  },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  lostRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  lostLink: { flex: 1, fontFamily: fonts.black, fontSize: 15, color: colors.ink, textDecorationLine: 'underline' },
});
