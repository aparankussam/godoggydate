// The Neighbarkhood post form. Posts use fixed templates (no open forum) and
// expire on their own. Without a template it first asks what kind of post this
// is, with the way into the lost-dog flow. Walkies and Sniff Spots have their own
// forms (WalkForm, SpotAskForm). Rules live in shared/cityFeed.ts.

import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { colors, fonts } from '../../constants/theme';
import { Heading, Paper, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import LostDogButton from '../LostDogButton';
import SirenIcon from '../SirenIcon';
import WalkForm from './WalkForm';
import SpotAskForm from './SpotAskForm';
import { formStyles, TEMPLATE_GLYPHS, TEMPLATE_ORDER } from './templates';
import { createCityPost, loadLostAlerts, uploadPostPhoto, type CityLostAlert } from '../../lib/cityFeed';
import { getBlockedUserIds } from '../../lib/blocks';
import { useSession } from '../../lib/session';
import {
  CITY_FEED_LIMITS, PHOTO_TEMPLATES, POST_TEMPLATES, SITTER_SWAP_LABELS, validatePostFields,
} from '../../../shared/cityFeed';
import type { PostTemplate, SitterSwap } from '../../../shared/cityFeed';

const SWAPS: SitterSwap[] = ['need', 'offer'];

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
  const [swap, setSwap] = useState<SitterSwap | null>(null);
  const [photo, setPhoto] = useState<string | null>(null); // the picked file, uploaded on Post
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const postingRef = useRef(false); // state alone lets a same-frame double tap through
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

  async function addPhoto() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], exif: false,
        // Both are needed to get a re-encoded JPEG back, even for HEIC (see uploadPostPhoto).
        quality: 0.7,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (!result.canceled && result.assets[0]) {
        setPhoto(result.assets[0].uri);
        setPostError(null);
      }
    } catch (error) {
      console.warn('Failed to pick a photo:', error);
      setPostError('We couldn’t open your photos. Please try again.');
    }
  }

  async function submit() {
    if (!template || postingRef.current) return;
    if (template === 'sitter_swap' && !swap) { setPostError('Choose Need a sitter or Can help.'); return; }
    const input = { template, text, place, ...(swap ? { swap } : {}) };
    // Checked before the upload, so a missing field doesn't leave a photo behind.
    const fields = validatePostFields(input);
    if (!fields.ok) { setPostError(fields.message); return; }
    postingRef.current = true;
    setPosting(true);
    setPostError(null);
    let photoUrl: string | undefined;
    if (photo && uid) {
      try {
        photoUrl = await uploadPostPhoto(uid, photo);
      } catch (error) {
        console.warn('Failed to upload the photo:', error);
        const message = error instanceof Error ? error.message : '';
        setPostError(message.startsWith('This photo format')
          ? message
          : 'The photo didn’t upload. Try again or post without it.');
        postingRef.current = false;
        setPosting(false);
        return;
      }
    }
    const err = await createCityPost({ ...input, photoUrl });
    postingRef.current = false;
    setPosting(false);
    if (err) { setPostError(err); return; }
    onPosted();
  }

  if (!template) {
    return (
      <Paper style={formStyles.form}>
        <Heading size={20}>What’s your bark about?</Heading>
        {TEMPLATE_ORDER.map((k) => (
          <PaperButton key={k} small label={POST_TEMPLATES[k].label} icon={TEMPLATE_GLYPHS[k]} onPress={() => setChosen(k)} />
        ))}
        {user && (
          <View style={styles.lostChoice}>
            <LostDogButton uid={user.uid} dogName={profile?.name?.trim() || 'Your dog'} row />
          </View>
        )}
        <PaperButton small label="Cancel" onPress={onCancel} />
      </Paper>
    );
  }

  if (template === 'walk_buddy') return <WalkForm onPosted={onPosted} onCancel={onCancel} />;
  if (template === 'recommend') return <SpotAskForm onAsked={onPosted} onCancel={onCancel} />;

  return (
    <Paper style={formStyles.form}>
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
      {template === 'sitter_swap' && (
        <View style={formStyles.chips}>
          {SWAPS.map((k) => (
            <PaperButton key={k} small label={SITTER_SWAP_LABELS[k]} selected={swap === k} onPress={() => setSwap(k)} />
          ))}
        </View>
      )}
      <TextInput
        style={[formStyles.input, formStyles.multiline]} value={text} onChangeText={setText} multiline
        maxLength={CITY_FEED_LIMITS.maxTextLength} placeholder="Keep it short and friendly"
        placeholderTextColor={colors.brownMid} accessibilityLabel="Post text"
      />
      <TextInput
        style={formStyles.input} value={place} onChangeText={setPlace} maxLength={CITY_FEED_LIMITS.maxPlaceLength}
        placeholder={POST_TEMPLATES[template].placeRequired ? 'Where? (required)' : 'Where? (optional)'}
        placeholderTextColor={colors.brownMid} accessibilityLabel="Place"
      />
      {PHOTO_TEMPLATES.includes(template) && (photo ? (
        <View style={styles.photoRow}>
          <Image source={{ uri: photo }} style={styles.thumb} accessible accessibilityLabel="Your photo" />
          <PaperButton small label="Remove photo" disabled={posting} onPress={() => setPhoto(null)} />
        </View>
      ) : (
        <PaperButton small label="Add a photo" icon="camera-outline" disabled={posting} onPress={() => void addPhoto()} />
      ))}
      {postError && <Slip tone="error"><Text style={type.body}>{postError}</Text></Slip>}
      <PinkButton label="Post" onPress={submit} busy={posting} disabled={!text.trim()} />
      <PaperButton small label="Cancel" onPress={onCancel} />
    </Paper>
  );
}

const styles = StyleSheet.create({
  lostChoice: { borderTopWidth: 2, borderTopColor: colors.ink, paddingTop: 10 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 72, height: 72, borderRadius: 12, borderWidth: 2, borderColor: colors.ink },
  lostRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  lostLink: { flex: 1, fontFamily: fonts.black, fontSize: 15, color: colors.ink, textDecorationLine: 'underline' },
});
