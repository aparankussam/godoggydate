// mobile/lib/useDogBookings.ts
// A dog's bookings, read again whenever their screen or the app comes back to the
// front, and on a pull to refresh. Web does the same on window focus.

import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { dogBookings, type DogBooking } from './business';

const readers = new Set<() => Promise<unknown>>();

/** For a pull to refresh: everything on the focused screen reads again. */
export const reloadBookings = () => Promise.all([...readers].map((read) => read()));

/** Runs `read` now, and again each time the screen or the app comes back. `read` must not reject. */
export function useRereading(read: () => Promise<unknown>) {
  useFocusEffect(useCallback(() => {
    void read();
    readers.add(read);
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') void read(); });
    return () => { readers.delete(read); app.remove(); };
  }, [read]));
}

/** Without a business id: the dog's bookings with every business. */
export function useDogBookings(dogId: string, businessId?: string) {
  const [bookings, setBookings] = useState<DogBooking[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const { bookings: found } = await dogBookings(dogId, businessId);
      if (mine === latest.current) { setBookings(found); setFailed(false); }
    } catch {
      if (mine === latest.current) setFailed(true);
    }
  }, [dogId, businessId]);
  useRereading(reload);
  return { bookings, failed, reload };
}
