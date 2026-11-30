// Plan a walk: day, start time, place and an optional note, with a preview of
// how it will list. Rules live in shared/cityFeed.ts.

import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../../constants/theme';
import { Heading, Label, Paper, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import { formStyles } from './templates';
import { createCityPost } from '../../lib/cityFeed';
import { packDayStartMs } from '../../lib/packDay';
import { listMyPlaceTags, type MyPlaceTag } from '../../lib/places';
import { useSession } from '../../lib/session';
import { CITY_FEED_LIMITS, localDateOf, walkStartProblem, walkWhen } from '../../../shared/cityFeed';
import type { CityPost } from '../../../shared/cityFeed';
import { packDayStartTimes } from '../../../shared/packDay';

const TIMES = packDayStartTimes();
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Today, Tomorrow, then the next 5 days. */
function walkDays(): Array<{ value: string; label: string }> {
  const now = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
    const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow'
      : `${WEEKDAYS[day.getDay()]} ${day.getMonth() + 1}/${day.getDate()}`;
    return { value: localDateOf(day.getTime()), label };
  });
}

export default function WalkForm({ onPosted, onCancel }: { onPosted: () => void; onCancel: () => void }) {
  const uid = useSession().user?.uid;
  const [days] = useState(walkDays);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [parks, setParks] = useState<MyPlaceTag[]>([]);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const postingRef = useRef(false); // state alone lets a same-frame double tap through

  useEffect(() => {
    if (!uid) return undefined;
    let active = true;
    // The chips are a shortcut; without them the field still works.
    void listMyPlaceTags(uid)
      .then((tags) => { if (active) setParks(tags.filter((t) => t.category === 'park')); })
      .catch((e) => console.warn('Failed to load parks:', e));
    return () => { active = false; };
  }, [uid]);

  const startsAtMs = packDayStartMs(date, time);
  const when = startsAtMs
    ? walkWhen({ startsAtMs, localDate: date, localTime: time } as CityPost, Date.now())
    : '';

  async function submit() {
    if (postingRef.current) return;
    const problem = !startsAtMs ? 'Pick a day and a time.'
      : walkStartProblem(startsAtMs, Date.now())
        ?? (place.trim() ? null : 'Add where, so neighbors know if it’s near them.');
    if (problem || !startsAtMs) { setError(problem); return; }
    postingRef.current = true;
    setPosting(true);
    setError(null);
    const err = await createCityPost({
      template: 'walk_buddy', text: note, place, startsAtMs, localDate: date, localTime: time,
    });
    postingRef.current = false;
    setPosting(false);
    if (err) { setError(err); return; }
    onPosted();
  }

  return (
    <Paper style={formStyles.form}>
      <Heading size={20}>Plan a walk</Heading>
      <Label>Day</Label>
      <View style={formStyles.chips}>
        {days.map((d) => (
          <PaperButton key={d.value} small label={d.label} selected={date === d.value} onPress={() => setDate(d.value)} />
        ))}
      </View>
      <Label>Time</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.times} keyboardShouldPersistTaps="handled">
        {TIMES.map((t) => (
          <PaperButton key={t.value} small label={t.label} selected={time === t.value} onPress={() => setTime(t.value)} />
        ))}
      </ScrollView>
      <Label>Where</Label>
      {parks.length > 0 && (
        <View style={formStyles.chips}>
          {parks.map((p) => (
            <PaperButton key={p.placeId} small label={p.name} icon="tree" selected={place === p.name} onPress={() => setPlace(p.name)} />
          ))}
        </View>
      )}
      <TextInput
        style={formStyles.input} value={place} onChangeText={setPlace} maxLength={CITY_FEED_LIMITS.maxPlaceLength}
        placeholder="Park or meeting spot" placeholderTextColor={colors.brownMid} accessibilityLabel="Where"
      />
      <Label>Note (optional)</Label>
      <TextInput
        style={[formStyles.input, formStyles.multiline]} value={note} onChangeText={setNote} multiline
        maxLength={CITY_FEED_LIMITS.maxTextLength} accessibilityLabel="Note (optional)"
      />
      {!!when && (
        <Slip live>
          <Text style={type.strong}>{place.trim() ? `${when} · ${place.trim()}` : when}</Text>
          {!!note.trim() && <Text style={type.body}>{note.trim()}</Text>}
        </Slip>
      )}
      {error && <Slip tone="error"><Text style={type.body}>{error}</Text></Slip>}
      <PinkButton label="Post walk" onPress={() => void submit()} busy={posting} />
      <PaperButton small label="Cancel" onPress={onCancel} />
    </Paper>
  );
}

const styles = StyleSheet.create({
  times: { gap: 6 },
});
