'use client';
// web/components/business/NotificationsCard.tsx
// Turns on, fixes or tests notifications on this browser. A business needs them:
// a booking request reaches the manager as a notification.

import { useEffect, useState } from 'react';
import { FormError } from '../neighbarkhood/formParts';
import { sendBusinessTestPush } from '../../lib/business';
import { placeErrorMessage } from '../../lib/places';
import { enablePushNotifications, ensurePushRegisteredIfGranted, getPushDeviceState } from '../../lib/push';
import type { PushDeviceState } from '../../../shared/pushDevice';

const NOT_ARRIVING = 'If nothing arrives in a minute, notifications aren’t reaching this device.';

export default function NotificationsCard({ userId }: { userId: string }) {
  const [state, setState] = useState<PushDeviceState | null>(null);
  const [signedUp, setSignedUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function read(registered: boolean) {
    const s = await getPushDeviceState();
    setState(s);
    setSignedUp(registered);
    return s;
  }

  // Register this device if permission is already granted, then read the state.
  async function check() {
    setError(null); setBusy(true);
    try { await read(await ensurePushRegisteredIfGranted(userId)); }
    catch { setError('Couldn’t check notifications. Reload this page.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    void check();
    // Read once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function turnOn() {
    setBusy(true); setError(null);
    try {
      const ok = await enablePushNotifications(userId);
      if (!ok && (await read(false)) === 'ask') setError('Couldn’t turn notifications on. Try again.');
      else await read(ok);
    } catch { setError('Couldn’t turn notifications on. Try again.'); }
    finally { setBusy(false); }
  }

  async function test() {
    setBusy(true); setError(null); setSent(false);
    try { await sendBusinessTestPush(); setSent(true); }
    catch (failure) { setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.')); }
    finally { setBusy(false); }
  }

  const p = 'text-[15px] font-bold text-brown';
  return (
    <section className="card space-y-3 p-4" aria-labelledby="notif-title">
      <h2 id="notif-title" className="font-display text-[20px] leading-none text-brown">Notifications</h2>
      {!state && !error && <p role="status" className={p}>Checking notifications…</p>}
      {state === 'ask' && (
        <>
          <p className={p}>Booking requests reach you as notifications.</p>
          <button type="button" disabled={busy} onClick={() => void turnOn()} className="btn-primary min-h-[48px] w-full disabled:opacity-50">Turn on notifications</button>
        </>
      )}
      {state === 'blocked' && (
        <p className={p}>Notifications are blocked for GoDoggyDate in this browser. Open the site settings (the icon next to the address), allow notifications, then reload this page.</p>
      )}
      {state === 'add-to-home-screen' && (
        <>
          <p className="text-[16px] font-black text-brown">On an iPhone, notifications only work from your home screen</p>
          <ol className={`${p} list-decimal space-y-1 pl-5`}>
            <li>Tap Share in Safari.</li>
            <li>Tap “Add to Home Screen”.</li>
            <li>Open GoDoggyDate from the new icon.</li>
            <li>Sign in again, then turn on notifications.</li>
          </ol>
        </>
      )}
      {state === 'unsupported' && <p className={p}>This browser can’t show notifications. Use Chrome or Safari.</p>}
      {state === 'on' && !signedUp && (
        <>
          <p className={p}>This device couldn’t finish setting up notifications. Check your connection and try again.</p>
          <button type="button" disabled={busy} onClick={() => void check()} className="btn-secondary min-h-[48px] w-full disabled:opacity-50">Try again</button>
        </>
      )}
      {state === 'on' && signedUp && (
        <>
          <p className={p}>Notifications are on for this device.</p>
          <button type="button" disabled={busy} onClick={() => void test()} className="btn-secondary min-h-[48px] w-full disabled:opacity-50">Send a test notification</button>
          {sent && (
            <>
              <p role="status" className={p}>Sent. It should appear within a few seconds, even with this page open.</p>
              <p className="text-[14px] font-extrabold text-brown-mid">{NOT_ARRIVING}</p>
            </>
          )}
        </>
      )}
      <FormError>{error}</FormError>
    </section>
  );
}
