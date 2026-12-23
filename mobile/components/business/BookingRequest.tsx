// What an owner fills in to ask one business for a time. Times are the business's
// own clock, and the server decides which ones are open.
// Mirrors web/components/business/BookingRequest.tsx.

import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import DatePickButton, { fromUsDate, toUsDate } from '../DatePickButton';
import { Glyph, Heading, Label, Paper, PaperButton, PinkButton, Slip, ink, paper, type } from '../pack/kit';
import { formStyles } from '../neighbarkhood/templates';
import { CallLine } from './ListingBits';
import { bookingSlots, otherZone, requestBooking, type BookingSlots } from '../../lib/business';
import { placeErrorMessage } from '../../lib/places';
import { BUSINESS_TEXT, formatBookingWhen, formatClock, formatFromPrice, timeZoneName, type Business } from '../../../shared/business';

/** The picker's limit for one of the business's days, as a day on this phone's calendar. */
const onCalendar = (iso: string, hour: number) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8)), hour);

export default function BookingRequest({ business, dog, onSent }: {
  business: Business; dog: { dogId: string; name: string }; onSent: () => void;
}) {
  const [serviceId, setServiceId] = useState('');
  const [member, setMember] = useState('');                  // '' is "Anyone"
  const [date, setDate] = useState('');                      // '' is the first day the server offers
  const [time, setTime] = useState('');
  const [slots, setSlots] = useState<(BookingSlots & { key: string }) | null>(null);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const [firstName, setFirstName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false); // state alone lets a same-frame double tap through

  const services = business.services.filter((s) => s.active);
  const team = business.team.filter((m) => m.active);
  const service = services.find((s) => s.id === serviceId);
  const bookable = !!service?.bookable;
  const key = `${serviceId}|${member}|${date}|${again}`;
  const current = slots && slots.key === key ? slots : null;
  const picked = current?.times.includes(time) ? time : '';
  const closedThatDay = !!current && !business.hours[new Date(`${current.date}T00:00:00Z`).getUTCDay()];
  const share = `Share ${dog.name}’s profile and these details with ${business.name}`;

  useEffect(() => {
    if (!bookable) return undefined;
    let stale = false;
    setSlotError(null);
    bookingSlots({ businessId: business.id, serviceId, teamMemberId: member || null, date: date || null })
      .then((r) => { if (!stale) setSlots({ ...r, key }); })
      .catch((failure) => { if (!stale) setSlotError(placeErrorMessage(failure, 'Couldn’t load open times. Check your connection and try again.')); });
    return () => { stale = true; };
  }, [business.id, serviceId, member, date, key, bookable]);
  // "Request sent." is for the moment; the booking's card says where it stands from then on.
  useEffect(() => {
    if (!sent) return undefined;
    const timer = setTimeout(() => setSent(false), 6000);
    return () => clearTimeout(timer);
  }, [sent]);

  async function send() {
    if (busy.current || !current || !picked || !consent || !firstName.trim()) return;
    busy.current = true; setSending(true); setError(null); setSent(false);
    try {
      await requestBooking({
        businessId: business.id, serviceId, teamMemberId: member || null, dogId: dog.dogId, localDate: current.date, localTime: picked,
        firstName: firstName.trim(), phone: phone.trim(), note: note.trim(), consent: true,
      });
      setServiceId(''); setMember(''); setDate(''); setTime(''); setNote(''); setConsent(false); setSent(true);
      setAgain((n) => n + 1); // the time just asked for is no longer open
      AccessibilityInfo.announceForAccessibility('Request sent.');
      onSent();
    } catch (failure) {
      setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.'));
      if ((failure as { code?: string }).code === 'functions/failed-precondition') { setTime(''); setAgain((n) => n + 1); }   // the times may have changed
    }
    busy.current = false; setSending(false);
  }

  return (
    <Paper style={styles.card}>
      <Heading size={22}>Booking for {dog.name}</Heading>
      {sent && <Text style={type.strong}>Request sent.</Text>}
      {services.length === 0 && (
        <CallLine style={type.body} before={`No services to book here yet. Call ${business.name} on `} phone={business.phone} after="." />
      )}
      {services.map((s) => {
        const on = s.id === serviceId;
        const meta = [`${s.minutes} min`, formatFromPrice(s.priceFromCents), s.bookable ? '' : 'Call us'].filter(Boolean).join(' · ');
        return (
          <Pressable
            key={s.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${s.name}, ${meta}`}
            onPress={() => { setServiceId(s.id); setTime(''); setSent(false); setError(null); }}
            style={[styles.service, on && styles.serviceOn]}
          >
            <Text style={[type.strong, styles.shrink, on && styles.onInk]}>{s.name}</Text>
            <Text style={[type.small, on && styles.onInk]}>{meta}</Text>
          </Pressable>
        );
      })}

      {service && !service.bookable && (
        <CallLine style={type.body} before={`Call ${business.name} on `} phone={business.phone} after=" to book this one." />
      )}

      {service && bookable && (
        <>
          {team.length > 0 && (
            <>
              <Label>Who with?</Label>
              <View style={formStyles.chips}>
                {/* With no day chosen, another person's first open day can differ: the time is picked again. */}
                {[{ id: '', name: 'Anyone' }, ...team].map((m) => (
                  <PaperButton key={m.id} small label={m.name} selected={member === m.id} onPress={() => { setMember(m.id); if (!date) setTime(''); }} />
                ))}
              </View>
            </>
          )}

          {slots && (
            <>
              <Label>Day</Label>
              <DatePickButton
                label="Day" value={toUsDate(date || slots.date)} text={toUsDate(date || slots.date)}
                min={onCalendar(slots.firstDate, 0)} max={onCalendar(slots.lastDate, 23)}
                onPick={(us) => setDate(fromUsDate(us))}
              />
            </>
          )}
          {otherZone(business.timeZone) && <Text style={type.soft}>Times are {business.name}’s local time ({timeZoneName(business.timeZone)}).</Text>}

          <Label>Time</Label>
          {!current && !slotError && <Text style={type.soft} accessibilityLiveRegion="polite">Looking for open times…</Text>}
          {current && current.times.length === 0 && (
            <Text style={type.soft}>{closedThatDay ? `${business.name} is closed that day.` : 'No open times that day.'} Try another.</Text>
          )}
          {current && current.times.length > 0 && (
            <View style={formStyles.chips}>
              {current.times.map((t) => (
                <PaperButton key={t} small label={formatClock(t)} selected={picked === t} onPress={() => setTime(t)} />
              ))}
            </View>
          )}
          {slotError && (
            <>
              <Slip tone="error">{slotError}</Slip>
              <PaperButton small label="Try again" icon="refresh" onPress={() => setAgain((n) => n + 1)} />
            </>
          )}

          <Label>Your first name</Label>
          <TextInput
            style={formStyles.input} value={firstName} onChangeText={setFirstName} maxLength={BUSINESS_TEXT.personName}
            textContentType="givenName" returnKeyType="done" accessibilityLabel="Your first name"
          />
          <Label>Your phone (optional)</Label>
          <TextInput
            style={formStyles.input} value={phone} onChangeText={setPhone} maxLength={BUSINESS_TEXT.phone}
            keyboardType="phone-pad" textContentType="telephoneNumber" accessibilityLabel="Your phone (optional)"
            accessibilityHint={`So they can call when ${dog.name} is ready.`}
          />
          <Text style={type.small}>So they can call when {dog.name} is ready.</Text>
          <Label>Note (optional)</Label>
          <TextInput
            style={[formStyles.input, formStyles.multiline]} value={note} onChangeText={setNote} multiline
            maxLength={BUSINESS_TEXT.note} accessibilityLabel="Note (optional)"
          />

          <Pressable
            style={styles.consent} onPress={() => setConsent((v) => !v)}
            accessibilityRole="checkbox" accessibilityState={{ checked: consent }} accessibilityLabel={share}
          >
            <View style={[styles.box, consent && styles.boxOn]}>{consent && <Glyph name="check-bold" size={16} color={paper} />}</View>
            <Text style={[type.body, styles.consentText]}>{share}</Text>
          </Pressable>
          {error && <Slip tone="error">{error}</Slip>}
          <PinkButton
            label={sending ? 'Sending…' : picked && current ? `Request ${formatBookingWhen({ localDate: current.date, localTime: picked })}` : 'Request a time'}
            onPress={() => void send()} busy={sending} disabled={!picked || !consent || !firstName.trim()}
          />
        </>
      )}
    </Paper>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  service: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12,
    minHeight: 48, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 2, borderColor: ink, borderRadius: 16, backgroundColor: paper,
  },
  serviceOn: { backgroundColor: ink },
  onInk: { color: paper },
  shrink: { flexShrink: 1 },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: ink, alignItems: 'center', justifyContent: 'center', backgroundColor: paper },
  boxOn: { backgroundColor: ink },
  consentText: { flex: 1 },
});
