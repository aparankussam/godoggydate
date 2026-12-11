// mobile/components/packHost/FlyerPreview.tsx
// Step 2: the flyer neighbors will see, a Change on every line, then the rules and the tick.

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../../constants/theme';
import { Heading, Paper } from '../pack/kit';
import PackDayRules from '../PackDayRules';
import { PACK_DAY_FORMATS, PACK_DAY_LIMITS } from '../../../shared/packDay';
import { relativeWhenLabel } from '../../../shared/packDayPlans';
import { spanLabel } from '../../../shared/packHostDraft';
import type { HostDraft } from '../../../shared/packHostDraft';
import { PackDayPicture } from './PlanPicker';

interface Props {
  draft: HostDraft;
  dogName: string;
  dogPhoto: string | null;
  city: string;
  now: Date;
  accepted: boolean;
  onAccept: (accepted: boolean) => void;
  onChangeTitle: () => void;
  onChangeWhen: () => void;
  onChangeWhere: () => void;
  onChangeCount: () => void;
  onNote: (note: string) => void;
}

function Change({ onPress, label }: { onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Change ${label}`} style={styles.change}>
      <Text style={styles.changeText}>Change</Text>
    </Pressable>
  );
}

function Row({ onChange, label, children }: { onChange: () => void; label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>{children}</View>
      <Change onPress={onChange} label={label} />
    </View>
  );
}

export default function FlyerPreview({ draft, dogName, dogPhoto, city, now, accepted, onAccept, onChangeTitle, onChangeWhen, onChangeWhere, onChangeCount, onNote }: Props) {
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Heading size={32}>Here’s your flyer</Heading>
        <Text style={styles.sub}>This is what neighbors will see. Tap Change on any line to edit it.</Text>
      </View>

      <View style={styles.flyer} accessibilityLabel="Flyer preview">
        <View style={styles.hero}>
          <PackDayPicture format={draft.format} photo={dogPhoto} style={StyleSheet.absoluteFill} />
          <Text style={styles.tag}>{PACK_DAY_FORMATS[draft.format].label}</Text>
        </View>
        <View style={[styles.row, styles.titleRow]}>
          <Text style={styles.title} accessibilityRole="header">{draft.title}</Text>
          <Change onPress={onChangeTitle} label="title" />
        </View>
        <Row onChange={onChangeWhen} label="day and time">
          <Text style={styles.main}>{draft.localDate ? relativeWhenLabel(draft.localDate, draft.localTime, now).replace(/ · [^·]*$/, '') : ''}</Text>
          <Text style={styles.small}>{spanLabel(draft.localTime, draft.durationMinutes)}</Text>
        </Row>
        <Row onChange={onChangeWhere} label="where">
          <Text style={styles.main}>{draft.placeName}</Text>
          {city ? <Text style={styles.small}>{city}</Text> : null}
        </Row>
        <Row onChange={onChangeCount} label="dog count">
          <Text style={styles.main}>{dogName} is hosting · {draft.capacity} spots open</Text>
        </Row>
      </View>

      <View style={{ gap: 4 }}>
        <Text style={styles.noteLabel}>
          Note for guests <Text style={styles.small}>(optional)</Text>
        </Text>
        <TextInput
          style={styles.noteInput}
          value={draft.note}
          onChangeText={onNote}
          maxLength={PACK_DAY_LIMITS.maxNoteLength}
          placeholder="Where to park, which gate, bring water…"
          placeholderTextColor={colors.brownMid}
          multiline
          textAlignVertical="top"
          accessibilityLabel="Note for guests, optional"
        />
        <Text style={styles.smallPrint}>No links or phone numbers. Members who match after you meet can message each other in the app.</Text>
      </View>

      <Paper>
        <PackDayRules accepted={accepted} onChange={onAccept} agreeLabel="I’ll follow these and remind my guests"
          footer={
            <Text style={styles.smallPrint}>
              GoDoggyDate doesn’t verify dogs or owners, and the host isn’t responsible for other people’s dogs.
            </Text>
          }
        />
      </Paper>
    </View>
  );
}

const styles = StyleSheet.create({
  // No lineHeight: with one, iOS drew only the first line here until something re-rendered it.
  smallPrint: { fontFamily: fonts.bold, fontSize: 13, color: colors.brownMid },
  sub: { fontFamily: fonts.bold, fontSize: 14, color: colors.brownMid },
  noteLabel: { fontFamily: fonts.black, fontSize: 14, color: colors.ink },
  noteInput: { minHeight: 88, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.white, borderRadius: 16, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, fontFamily: fonts.bold, fontSize: 16, color: colors.ink },
  flyer: { overflow: 'hidden', borderRadius: 22, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.cream },
  hero: { height: 170, borderBottomWidth: 2, borderColor: colors.ink, justifyContent: 'flex-end', alignItems: 'flex-start', padding: 12 },
  tag: { overflow: 'hidden', borderRadius: 999, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.gold, paddingHorizontal: 10, paddingVertical: 2, fontFamily: fonts.black, fontSize: 12, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 6, paddingVertical: 6, borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.ink },
  titleRow: { borderTopWidth: 0 },
  title: { flex: 1, fontFamily: fonts.display, fontSize: 28, color: colors.ink },
  main: { fontFamily: fonts.black, fontSize: 15, color: colors.ink },
  small: { fontFamily: fonts.bold, fontSize: 13, color: colors.brownMid },
  change: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 8 },
  changeText: { fontFamily: fonts.black, fontSize: 12, color: colors.ink, textDecorationLine: 'underline' },
});
