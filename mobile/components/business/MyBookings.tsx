// The caller's bookings with one business: where each stands and what they can
// still do about it. Re-read on focus, on a pull and after each action.
// Mirrors web/components/business/MyBookings.tsx.

import { useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Heading, Paper, PaperButton, PinkButton, Slip, type } from '../pack/kit';
import { CallLine } from './ListingBits';
import { otherZone, ownerBookingAction, type DogBooking } from '../../lib/business';
import { placeErrorMessage } from '../../lib/places';
import { useDogBookings } from '../../lib/useDogBookings';
import { formatBookingWhen, isOpenStatus, timeZoneName } from '../../../shared/business';

function Card({ booking: b, onDone }: { booking: DogBooking; onDone: () => Promise<void> }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const past = b.startsAtMs <= Date.now();
  // Nothing can be done about a request whose time has gone by; the sweep will mark it expired.
  const status = isOpenStatus(b.status) && past ? 'expired' : b.status;
  const when = formatBookingWhen(b);
  const upcoming = status === 'confirmed' && !past;

  async function act(action: 'accept' | 'cancel') {
    if (busy.current) return;
    busy.current = true; setSending(true); setError(null);
    try { await ownerBookingAction(b.id, action); }
    catch (failure) { setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.')); }
    await onDone();
    busy.current = false; setSending(false);
  }

  function askThenCancel(title: string, message: string, confirm = 'Cancel booking') {
    Alert.alert(title, message, [
      { text: 'Not now', style: 'cancel' },
      { text: confirm, style: 'destructive', onPress: () => void act('cancel') },
    ]);
  }

  return (
    <Paper style={styles.card}>
      <Text style={type.soft}>{b.serviceName}{b.teamMemberName ? ` · with ${b.teamMemberName}` : ''}</Text>
      {status !== 'proposed' && !upcoming && <Text style={type.strong}>{when}</Text>}
      {status === 'requested' && <Text style={type.strong}>Waiting for {b.businessName} to confirm</Text>}
      {status === 'proposed' && <Text style={type.strong}>{b.businessName} suggested {when}</Text>}
      {status === 'confirmed' && <Text style={type.strong}>{past ? 'Done' : `Confirmed · ${when}`}</Text>}
      {status === 'declined' && <Text style={type.strong}>{b.businessName} couldn’t take this one</Text>}
      {status === 'expired' && <CallLine style={type.strong} before={`This one expired. Call ${b.businessName} on `} phone={b.businessPhone} after="." />}
      {status === 'cancelled' && <Text style={type.strong}>{b.cancelledBy === 'founder' ? 'GoDoggyDate' : b.businessName} cancelled this booking.</Text>}
      {!!b.businessMessage && (status === 'proposed' || status === 'declined' || status === 'cancelled') && (
        <Text style={type.body}>“{b.businessMessage}”</Text>
      )}
      {status === 'proposed' && <Text style={type.soft}>“No thanks” cancels the whole booking.</Text>}
      {error && <Slip tone="error">{error}</Slip>}
      {status === 'requested' && (
        <PaperButton small label="Cancel request" busy={sending} onPress={() => askThenCancel('Cancel this request?', `${b.businessName} will be told.`, 'Cancel request')} />
      )}
      {status === 'proposed' && (
        <View style={styles.answers}>
          <PinkButton small label="Accept" busy={sending} onPress={() => void act('accept')} style={styles.answer} />
          <PaperButton
            small label="No thanks" disabled={sending} style={styles.answer}
            onPress={() => askThenCancel('Turn down this time?', 'This cancels the whole booking. To get a different time, send a new request.')}
          />
        </View>
      )}
      {upcoming && (
        <PaperButton small label="Cancel booking" busy={sending} onPress={() => askThenCancel('Cancel this booking?', `${b.businessName} will be told.`)} />
      )}
    </Paper>
  );
}

export default function MyBookings({ dogId, businessId }: { dogId: string; businessId: string }) {
  const { bookings, failed, reload } = useDogBookings(dogId, businessId);
  // The owner already knows about a booking they cancelled.
  const shown = (bookings ?? []).filter((b) => b.cancelledBy !== 'owner');
  if (failed && !bookings) return <Slip tone="error">Couldn’t load your bookings. Check your connection and pull to refresh.</Slip>;
  if (shown.length === 0) return null;
  const first = shown[0];
  return (
    <View style={styles.list}>
      <Heading size={22}>Your bookings</Heading>
      {failed && <Slip tone="error">Couldn’t refresh your bookings. Pull down to try again.</Slip>}
      {!first.businessListed && (
        <CallLine style={type.strong} before={`${first.businessName} is no longer listed here. Call them on `} phone={first.businessPhone} after="." />
      )}
      {otherZone(first.timeZone) && <Text style={type.body}>Times are {first.businessName}’s local time ({timeZoneName(first.timeZone)}).</Text>}
      {shown.map((b) => <Card key={b.id} booking={b} onDone={reload} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  card: { gap: 6 },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  answer: { flexGrow: 1 },
});
