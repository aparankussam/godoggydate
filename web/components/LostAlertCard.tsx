'use client';
// web/components/LostAlertCard.tsx
// A lost dog near you, pinned to the top of Neighbarkhood and styled as the
// emergency it is: photo, details, how long ago, and the two things a neighbor
// can do (report a sighting, share the poster). A dog found in the last day
// shows as "home" so the loop visibly closes. `compact` is the one-row form on
// the Neighbarkhood front screen. Mirrors mobile/components/LostAlertCard.tsx.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { lostAlertUrl, onHelpers, setHelping } from '../lib/lostDog';
import { lostFacts, timeAgo } from '../../shared/lostDog';
import { isFreshAlert } from '../../shared/postCards';
import { trackEvent } from '../lib/analytics';
import { Icon } from './icons';
import SirenBadge from './SirenBadge';
import ReportProfileMenu from './ReportProfileMenu';

// Where each paw of the "home safe" burst flies: x, y, turn.
const PAWS = [['-48px', '-26px', '-30deg'], ['34px', '-34px', '25deg'], ['-30px', '32px', '-12deg'], ['38px', '24px', '40deg']] as const;

export default function LostAlertCard({ id, data, uid, compact }: { id: string; data: Record<string, unknown>; uid: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const name = String(data.dogName ?? 'A dog');
  const mine = data.ownerId === uid;
  const photo = typeof data.photoUrl === 'string' ? data.photoUrl : undefined;
  const createdMs = Number(data.createdAtMs ?? 0);
  const found = data.status === 'found';
  const fresh = isFreshAlert(createdMs, Date.now());
  const [helpers, setHelpers] = useState({ count: 0, mine: false });
  useEffect(() => (found ? undefined : onHelpers(id, uid, setHelpers)), [id, uid, found]);
  const toggleHelping = () => {
    trackEvent('lost_helping', { on: !helpers.mine });
    setHelping(id, uid, !helpers.mine).catch(() => {});
  };
  const facts = lostFacts({
    breed: data.breed as string | undefined,
    size: data.size as string | undefined,
    markings: data.markings as string | undefined,
    microchipped: data.microchipped === true,
    medicines: Array.isArray(data.medicines) ? (data.medicines as string[]) : [],
    lastSeen: undefined,
    city: '',
    state: '',
  }).slice(0, 3);
  const ownerId = typeof data.ownerId === 'string' ? data.ownerId : '';
  // The menu hides itself on your own alert; the lists reload after a block.
  const report = !mine && ownerId ? (
    <ReportProfileMenu variant="dots" className="flex-none self-start" targetUserId={ownerId} targetName={name} lostAlertId={id} />
  ) : null;

  async function share() {
    trackEvent('lost_feed_share', {});
    const url = lostAlertUrl(id);
    const text = `Lost dog near ${String(data.city ?? 'us')}: ${name}. Please look out and share.`;
    try {
      if (navigator.share) { await navigator.share({ text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* cancelled */ }
  }

  if (found) {
    return (
      // overflow-hidden: the paws fly past the card's edge, which scrolled the page sideways on phones.
      <div className="relative overflow-hidden rounded-[1.1rem] border-[3px] border-emerald-700 bg-emerald-50 p-4">
        {/* One burst of paws; none with reduce motion. */}
        <span aria-hidden="true" className="pointer-events-none absolute right-8 top-6 text-emerald-700 motion-reduce:hidden">
          {PAWS.map(([tx, ty, rot]) => (
            <span key={rot} className="absolute animate-paw-burst" style={{ '--tx': tx, '--ty': ty, '--rot': rot } as React.CSSProperties}>
              <Icon name="paw" size={20} />
            </span>
          ))}
        </span>
        <p className="text-[12px] font-black uppercase tracking-wider text-emerald-700">🎉 Home safe</p>
        <p className="font-display text-[22px] leading-tight text-brown">{name} is home. Thank you, neighbors!</p>
        {report}
      </div>
    );
  }

  if (compact) {
    const lastSeen = data.lastSeen ? `Last seen: ${String(data.lastSeen)}` : '';
    const helping = helpers.count > 0 ? `${helpers.count} helping look` : '';
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-[18px] border-[3px] border-red-600 bg-red-50 px-3 py-2.5">
        <Link
          href={mine ? '/app/lost' : `/lost/${id}`}
          onClick={() => { if (!mine) trackEvent('lost_feed_sighting', {}); }}
          aria-label={[`Lost dog ${name}`, lastSeen, helping, mine ? 'Open your alert' : 'Open the alert'].filter(Boolean).join(', ')}
          className="flex min-h-[44px] min-w-[11rem] flex-1 items-center gap-2.5"
        >
          <SirenBadge live={fresh} />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-black text-rose">Lost dog nearby · Pinned</span>
            <span className="block truncate text-[15px] font-black text-brown">Lost: {name}</span>
            {lastSeen && <span className="block truncate text-[13px] font-bold text-brown-mid">{lastSeen}</span>}
            {helping && <span className="block text-[13px] font-black text-red-600">{helping}</span>}
          </span>
        </Link>
        {/* Together, so on a narrow screen they drop to the next line as a pair. */}
        <div className="ml-auto flex items-center gap-2">
          {!mine && (
            <button
              type="button"
              onClick={toggleHelping}
              aria-pressed={helpers.mine}
              aria-label={`I’m helping look for ${name}`}
              className={`flex min-h-[44px] flex-none items-center gap-1 rounded-full border-2 border-brown px-3 text-[14px] font-black ${helpers.mine ? 'bg-brown text-cream' : 'bg-paper text-brown'}`}
            >
              {helpers.mine && <Icon name="check" size={16} />}
              I’m helping
            </button>
          )}
          {report}
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[1.1rem] border-[3px] border-red-600 bg-paper">
      <p className="flex items-center gap-2 bg-red-600 px-3 py-1.5 text-[13px] font-black uppercase tracking-wider text-white">
        <SirenBadge live={fresh} /> Lost dog{createdMs > 0 ? ` · ${timeAgo(createdMs, Date.now())}` : ''}
      </p>
      <div className="flex gap-3 p-3">
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={`Photo of ${name}`} className="h-[88px] w-[88px] shrink-0 rounded-xl border-2 border-brown object-cover" />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-display text-[22px] leading-tight text-brown">{name}</p>
          {!!data.lastSeen && <p className="text-[14px] font-black text-brown">Last seen: {String(data.lastSeen)}</p>}
          {facts.map((f) => <p key={f} className="text-[13px] font-bold text-brown-mid">{f}</p>)}
          {helpers.count > 0 && (
            <p className="text-[13px] font-black text-red-600"><Icon name="flashlight" size={16} /> {helpers.count} {helpers.count === 1 ? 'neighbor is' : 'neighbors are'} helping look</p>
          )}
        </div>
        {report}
      </div>
      {!mine && (
        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={toggleHelping}
            aria-pressed={helpers.mine}
            className={`flex min-h-[44px] w-full items-center justify-center rounded-full border-2 border-brown text-[14px] font-black ${helpers.mine ? 'bg-brown text-cream' : 'bg-paper text-brown'}`}
          >
            {helpers.mine ? '✓ You’re helping look' : 'I’m helping look'}
          </button>
        </div>
      )}
      <div className="flex gap-2 px-3 pb-3">
        <Link
          href={mine ? '/app/lost' : `/lost/${id}`}
          onClick={() => trackEvent(mine ? 'lost_feed_own' : 'lost_feed_sighting', {})}
          className="flex min-h-[44px] flex-1 items-center justify-center rounded-full border-2 border-red-600 bg-red-600 px-2 text-[14px] font-black text-white"
        >
          {mine ? 'Open your alert' : 'I’ve seen this dog'}
        </Link>
        <button type="button" onClick={share} className="flex min-h-[44px] flex-1 items-center justify-center rounded-full border-2 border-brown bg-paper px-2 text-[14px] font-black text-brown">
          {copied ? 'Link copied' : 'Share the poster'}
        </button>
      </div>
    </div>
  );
}
