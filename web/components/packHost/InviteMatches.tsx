'use client';
// web/components/packHost/InviteMatches.tsx
// "Invite dogs {dog} already likes": up to three matches with an open chat. Each
// Invite posts the Pack Day link into that match's chat. One send per match per view.

import { useEffect, useRef, useState } from 'react';
import { fetchInvitableMatches, sendPackDayInvite } from '../../lib/packDayInvite';
import type { InvitableMatch } from '../../lib/packDayInvite';
import { packDayUrl } from '../../lib/packDay';
import { packDayInviteText } from '../../../shared/packDayPlans';

type RowState = 'sending' | 'sent' | 'failed';

interface Props {
  eventId: string;
  uid: string;
  dogName: string;
  title: string;
  whenLabel: string;
  /** Host view: say so when there is nobody to invite instead of hiding the card. */
  emptyNote?: string;
  /** Matches already invited (held by the page so it survives screen changes). */
  invited: ReadonlySet<string>;
  onInvited: (matchId: string) => void;
}

export default function InviteMatches({ eventId, uid, dogName, title, whenLabel, emptyNote, invited, onInvited }: Props) {
  const [matches, setMatches] = useState<InvitableMatch[] | null>(null);
  const [state, setState] = useState<Record<string, RowState>>({});
  const started = useRef(new Set<string>());

  useEffect(() => {
    let alive = true;
    void fetchInvitableMatches(uid).then((m) => alive && setMatches(m));
    return () => { alive = false; };
  }, [uid]);

  async function invite(m: InvitableMatch) {
    if (invited.has(m.matchId) || started.current.has(m.matchId)) return;
    started.current.add(m.matchId);
    setState((s) => ({ ...s, [m.matchId]: 'sending' }));
    try {
      await sendPackDayInvite({ matchId: m.matchId, uid, text: packDayInviteText({ dogName, title, whenLabel, url: packDayUrl(eventId) }) });
      onInvited(m.matchId);
      setState((s) => ({ ...s, [m.matchId]: 'sent' }));
    } catch {
      started.current.delete(m.matchId); // a failed send may be retried
      setState((s) => ({ ...s, [m.matchId]: 'failed' }));
    }
  }

  if (matches === null) return null;
  if (matches.length === 0) return emptyNote ? <p className="text-[14px] font-extrabold text-brown-mid">{emptyNote}</p> : null;

  return (
    <section aria-labelledby="pd-invite" className="space-y-2.5 rounded-[20px] border-2 border-brown bg-cream p-3.5 text-left">
      <h2 id="pd-invite" className="text-[15px] font-black text-brown">Invite dogs {dogName} already likes</h2>
      <ul className="space-y-2.5">
        {matches.map((m) => {
          const s = state[m.matchId] ?? (invited.has(m.matchId) ? 'sent' : undefined);
          return (
            <li key={m.matchId} className="flex items-center gap-2.5">
              {m.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.photo} alt="" className="h-10 w-10 flex-none rounded-full border-2 border-brown object-cover" />
              ) : (
                <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center rounded-full border-2 border-brown bg-note font-display text-[16px] text-brown">{m.dogName.slice(0, 2)}</span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-black text-brown">{m.dogName}</span>
                {s === 'failed' && <span role="alert" className="block text-[12px] font-extrabold text-red-700">Couldn&apos;t send. Try again.</span>}
              </span>
              <button
                type="button"
                onClick={() => void invite(m)}
                disabled={s === 'sending' || s === 'sent'}
                aria-label={s === 'sent' ? `${m.dogName} invited` : `Invite ${m.dogName}`}
                className={`min-h-[44px] min-w-[96px] rounded-full border-2 border-brown px-3 text-[13px] font-black ${s === 'sent' ? 'bg-brown text-cream' : 'bg-white text-brown disabled:opacity-60'}`}
              >
                {s === 'sent' ? 'Invited ✓' : s === 'sending' ? 'Sending…' : s === 'failed' ? 'Retry' : 'Invite'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
