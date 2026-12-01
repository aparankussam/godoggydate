// Private care-sheet notes: dogs/{dogId}/careNotes/sheet. Mirrors
// mobile/lib/careNotes.ts; fields and limits are in shared/careNotes.ts.
import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { careSheetTarget, cleanCareNotes, type CareNotes } from '../../shared/careNotes';
import type { SavedDogProfile } from './auth';
import { getFirebase } from '../shared/utils/firebase';

/** The notes for the card's dog. `canEdit` stays false until the server's copy
 *  has arrived, so a save can't overwrite notes with a missing or stale cache.
 *  shortcut: an edit made elsewhere while the form is open is overwritten (last
 *  save wins); save only the changed fields if households start co-editing. */
export function useCareNotes(profile: SavedDogProfile) {
  const { dogId, canEdit } = careSheetTarget(profile, getFirebase().auth.currentUser?.uid);
  const [loaded, setLoaded] = useState<{ dogId: string; notes: CareNotes; synced: boolean } | null>(null);

  useEffect(() => {
    if (!dogId) return;
    return onSnapshot(
      doc(getFirebase().db, 'dogs', dogId, 'careNotes', 'sheet'),
      { includeMetadataChanges: true },
      (snap) => {
        setLoaded({ dogId, notes: cleanCareNotes(snap.data()), synced: !snap.metadata.fromCache });
      },
      () => setLoaded(null),
    );
  }, [dogId]);

  const current = loaded && loaded.dogId === dogId ? loaded : null;
  return {
    notes: current?.notes ?? {},
    canEdit: canEdit && current?.synced === true,
    save: (next: CareNotes) =>
      setDoc(doc(getFirebase().db, 'dogs', dogId!, 'careNotes', 'sheet'), cleanCareNotes(next)),
  };
}
