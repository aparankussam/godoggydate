'use client';
// web/components/LostReportButton.tsx
// "Report or block" on the public lost-dog page. The server render never exposes
// the owner's id, so a signed-in visitor's browser reads it from the alert.

import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';
import { onAuthStateChanged } from '../lib/auth';
import ReportProfileMenu from './ReportProfileMenu';

export default function LostReportButton({ alertId, dogName }: { alertId: string; dogName: string }) {
  const [ownerId, setOwnerId] = useState('');

  useEffect(() => onAuthStateChanged(getFirebase().auth, (user) => {
    if (!user) { setOwnerId(''); return; }
    getDoc(doc(getFirebase().db, 'lostAlerts', alertId))
      .then((snap) => setOwnerId(String(snap.data()?.ownerId ?? '')))
      .catch(() => { /* signed-out or offline: no button */ });
  }), [alertId]);

  // The menu renders nothing on your own alert.
  return ownerId ? <ReportProfileMenu targetUserId={ownerId} targetName={dogName} lostAlertId={alertId} /> : null;
}
