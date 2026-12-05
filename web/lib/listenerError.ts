import { getFirebase } from '../shared/utils/firebase';

/** Error handler for a live listener. Signing out makes the rules refuse it a
 *  moment before React unsubscribes; that one is expected, so say nothing. */
export const listenerError = (label: string) => (error: unknown) => {
  if (getFirebase().auth.currentUser) console.warn(`${label} listener failed`, error);
};
