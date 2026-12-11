// mobile/components/packHost/HostTicket.tsx
// "Make my own": one ticket with every choice on it. No date is chosen until the host taps one.

import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Chip } from '../sticker';
import { PACK_DAY_FORMATS, PACK_DAY_FORMAT_KEYS, PACK_DAY_LIMITS, packDayStartTimes } from '../../../shared/packDay';
import { QUICK_START_TIMES, quickDays } from '../../../shared/packDayPlans';
import type { HostDraft } from '../../../shared/packHostDraft';
import MonthGrid from './MonthGrid';
import SpotField from './SpotField';

interface Props {
  draft: HostDraft;
  now: Date;
  suggestions: string[];
  onPatch: (patch: Partial<HostDraft>) => void;
}

const ALL_TIMES = packDayStartTimes();
const CAPACITIES = Array.from({ length: PACK_DAY_LIMITS.maxCapacity - PACK_DAY_LIMITS.minCapacity + 1 }, (_, i) => PACK_DAY_LIMITS.minCapacity + i);
const FORMAT_LABELS = { 'pack-walk': 'Pack walk', 'small-dog': 'Small dogs', 'slow-walk': 'Slow and calm' } as const;
const timeLabel = (value: string) => ALL_TIMES.find((t) => t.value === value)?.label.replace(':00', '') ?? value;

export default function HostTicket({ draft, now, suggestions, onPatch }: Props) {
  const days = quickDays(now);
  const [showGrid, setShowGrid] = useState(false);
  const [showOther, setShowOther] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const otherDay = draft.localDate !== null && !days.some((d) => d.localDate === draft.localDate);
  const otherTime = showOther || !QUICK_START_TIMES.includes(draft.localTime);
  const pickDay = (localDate: string) => { onPatch({ localDate }); setShowGrid(false); };

  return (
    <View style={styles.ticket}>
      <View style={styles.section}>
        <Text style={styles.eyebrow} accessibilityRole="header">What</Text>
        <View style={styles.row}>
          {PACK_DAY_FORMAT_KEYS.map((key) => (
            <Pressable key={key} onPress={() => onPatch({ format: key })} accessibilityRole="button" accessibilityLabel={FORMAT_LABELS[key]} accessibilityState={{ selected: draft.format === key }} style={[styles.format, draft.format === key && styles.on]}>
              <Text style={[styles.formatText, draft.format === key && styles.onText]}>{FORMAT_LABELS[key]}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.help}>{PACK_DAY_FORMATS[draft.format].blurb}</Text>
      </View>

      <View style={[styles.section, styles.divided]}>
        <Text style={styles.eyebrow} accessibilityRole="header">When</Text>
        <View style={styles.row}>
          {days.map((d) => {
            const on = draft.localDate === d.localDate;
            return (
              <Pressable key={d.localDate} onPress={() => pickDay(d.localDate)} accessibilityRole="button" accessibilityLabel={`${d.sub}, ${d.top} ${d.num}`} accessibilityState={{ selected: on }} style={[styles.day, on && styles.on]}>
                <Text style={styles.dayTop}>{d.top}</Text>
                <Text style={[styles.dayNum, on && styles.onText]}>{d.num}</Text>
                <Text style={[styles.daySub, on && styles.onText]} numberOfLines={1}>{d.sub}</Text>
              </Pressable>
            );
          })}
          <Pressable onPress={() => setShowGrid((v) => !v)} accessibilityRole="button" accessibilityLabel="Other day" accessibilityState={{ selected: otherDay, expanded: showGrid }} style={[styles.day, styles.dayOther, otherDay && styles.on]}>
            <Text style={[styles.dayNum, otherDay && styles.onText]}>{otherDay ? draft.localDate?.slice(8).replace(/^0/, '') : '+'}</Text>
            <Text style={[styles.daySub, otherDay && styles.onText]}>Other day</Text>
          </Pressable>
        </View>
        {showGrid && <MonthGrid now={now} value={draft.localDate} onPick={pickDay} />}

        <View style={[styles.row, { flexWrap: 'wrap', marginTop: 10 }]}>
          {QUICK_START_TIMES.map((t) => (
            <Chip key={t} label={timeLabel(t)} selected={draft.localTime === t && !showOther} style={styles.pill} onPress={() => { setShowOther(false); onPatch({ localTime: t }); }} />
          ))}
          <Chip label="Other" selected={otherTime} style={styles.pill} onPress={() => setShowOther(true)} />
        </View>
        {otherTime && (
          <View style={{ marginTop: 8, gap: 4 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityLabel="Start time">
              {ALL_TIMES.map((t) => <Chip key={t.value} label={t.label} selected={draft.localTime === t.value} style={styles.pill} onPress={() => onPatch({ localTime: t.value })} />)}
            </ScrollView>
            <Text style={styles.help}>Start times run 6:00 AM to 9:45 PM, when public parks are open.</Text>
          </View>
        )}
      </View>

      <View style={[styles.section, styles.divided]}>
        <SpotField label="Where" value={draft.placeName} suggestions={suggestions} onChange={(placeName) => onPatch({ placeName })} />
      </View>

      <View style={[styles.section, styles.divided]}>
        <View style={styles.between}>
          <Text style={styles.summary}>{draft.durationMinutes} min · up to {draft.capacity} dogs</Text>
          <Pressable onPress={() => setShowMore((v) => !v)} accessibilityRole="button" accessibilityLabel="Change length and number of dogs" accessibilityState={{ expanded: showMore }} style={styles.change}>
            <Text style={styles.changeText}>Change</Text>
          </Pressable>
        </View>
        {showMore && (
          <View style={{ gap: 8 }}>
            <View style={[styles.row, { flexWrap: 'wrap' }]} accessibilityLabel="How long">
              {PACK_DAY_LIMITS.durationOptions.map((m) => <Chip key={m} label={`${m} min`} selected={draft.durationMinutes === m} style={styles.pill} onPress={() => onPatch({ durationMinutes: m })} />)}
            </View>
            <View style={[styles.row, { flexWrap: 'wrap' }]} accessibilityLabel="Most dogs">
              {CAPACITIES.map((n) => <Chip key={n} label={String(n)} selected={draft.capacity === n} style={[styles.pill, { minWidth: 44, justifyContent: 'center' }]} onPress={() => onPatch({ capacity: n })} />)}
            </View>
          </View>
        )}
      </View>

      <View style={styles.titleBox}>
        <Text style={styles.titleLabel}>Title, written for you · tap to edit</Text>
        <TextInput
          style={styles.titleInput}
          value={draft.title}
          maxLength={PACK_DAY_LIMITS.maxTitleLength}
          placeholder="Pick a day and your title appears"
          placeholderTextColor={colors.brownLight}
          onChangeText={(title) => onPatch({ title, titleEdited: true })}
          // Left empty: go back to the title written for you.
          onBlur={() => { if (!draft.title.trim()) onPatch({ titleEdited: false }); }}
          returnKeyType="done"
          accessibilityLabel="Title"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ticket: { overflow: 'hidden', borderRadius: 22, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream },
  section: { padding: 14, gap: 8 },
  divided: { borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.ink },
  eyebrow: { fontFamily: fonts.black, fontSize: 12, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.brownMid },
  row: { flexDirection: 'row', gap: 8 },
  help: { fontFamily: fonts.bold, fontSize: 12, color: colors.brownMid },
  on: { backgroundColor: colors.ink },
  onText: { color: colors.cream },
  format: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.white },
  formatText: { fontFamily: fonts.black, fontSize: 13, textAlign: 'center', color: colors.ink },
  day: { flex: 1, minHeight: 72, alignItems: 'center', overflow: 'hidden', borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.white, paddingBottom: 6 },
  dayOther: { justifyContent: 'center' },
  dayTop: { alignSelf: 'stretch', textAlign: 'center', fontFamily: fonts.black, fontSize: 10, textTransform: 'uppercase', paddingVertical: 2, backgroundColor: colors.primary, color: colors.ink },
  dayNum: { fontFamily: fonts.display, fontSize: 24, color: colors.ink },
  daySub: { fontFamily: fonts.bold, fontSize: 11, color: colors.ink },
  pill: { minHeight: 44, justifyContent: 'center' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summary: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  change: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  changeText: { fontFamily: fonts.black, fontSize: 13, color: colors.ink, textDecorationLine: 'underline' },
  titleBox: { padding: 14, gap: 4, borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.ink, backgroundColor: colors.note },
  titleLabel: { fontFamily: fonts.black, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.brownMid },
  titleInput: { minHeight: 44, fontFamily: fonts.display, fontSize: 22, color: colors.ink },
});
