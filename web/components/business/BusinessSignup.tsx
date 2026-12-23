'use client';
// web/components/business/BusinessSignup.tsx
// The form a business fills in to list itself. The Apple listing only proves
// which place it is: its name is shown, never copied into a field or saved.

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import PlaceSearch from './PlaceSearch';
import { FormError, INPUT, LABEL } from '../neighbarkhood/formParts';
import { createBusiness } from '../../lib/business';
import { placeErrorMessage } from '../../lib/places';
import type { SpotPick } from '../../lib/spots';
import { BUSINESS_CATEGORIES, BUSINESS_TEXT, timeZoneChoices, timeZoneName, usTimeZone } from '../../../shared/business';
import { PLACE_CATEGORIES, type PlaceCategory } from '../../../shared/places';
import { US_STATE_CODES } from '../../../shared/profileInput';

export default function BusinessSignup() {
  const router = useRouter();
  const [category, setCategory] = useState<PlaceCategory>('groomer');
  const [picked, setPicked] = useState<{ pick: SpotPick; title: string } | null>(null);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const deviceZone = usTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [timeZone, setTimeZone] = useState(deviceZone);
  const [phone, setPhone] = useState('');
  const [yourName, setYourName] = useState('');
  const [role, setRole] = useState('');
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sendingRef = useRef(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sendingRef.current) return;
    if (!picked) { setError('Find your business on Apple Maps first.'); return; }
    if (!agree) { setError('Tick the box to say you can act for this business.'); return; }
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      await createBusiness({
        ...picked.pick, category, name: name.trim(), city: city.trim(), state, phone: phone.trim(),
        yourName: yourName.trim(), role: role.trim(), timeZone, agree: true,
      });
      router.replace('/business/manage');
    } catch (failure) {
      setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.'));
      sendingRef.current = false;
      setSending(false);
    }
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, max: number, extra?: { type?: string; autoComplete?: string }) => (
    <div>
      <label className={LABEL} htmlFor={id}>{label}</label>
      <input id={id} value={value} onChange={(e) => set(e.target.value)} maxLength={max} required className={`${INPUT} min-h-[44px]`} {...extra} />
    </div>
  );

  return (
    <form onSubmit={submit} className="card space-y-4 p-4">
      <h2 className="font-display text-[22px] leading-none text-brown">List your business</h2>
      <div>
        <label className={LABEL} htmlFor="biz-category">What kind of business?</label>
        <select id="biz-category" value={category} onChange={(e) => setCategory(e.target.value as PlaceCategory)} className={`${INPUT} min-h-[44px]`}>
          {BUSINESS_CATEGORIES.map((c) => <option key={c} value={c}>{PLACE_CATEGORIES[c].label}</option>)}
        </select>
      </div>
      {picked ? (
        <p className="flex flex-wrap items-center gap-x-2 text-[15px] font-black text-brown">
          <span className="break-words">Picked: {picked.title}</span>
          <button type="button" onClick={() => setPicked(null)} className="inline-flex min-h-[44px] items-center font-bold underline underline-offset-2">Change</button>
        </p>
      ) : (
        <PlaceSearch label="Find your business on Apple Maps" placeholder="Search for your business" byNameButton="Use this business" onPick={(pick, title) => setPicked({ pick, title })} />
      )}
      {field('biz-name', 'Business name', name, setName, BUSINESS_TEXT.name)}
      {field('biz-city', 'City', city, setCity, BUSINESS_TEXT.city)}
      <div>
        <label className={LABEL} htmlFor="biz-state">State</label>
        <select id="biz-state" value={state} onChange={(e) => setState(e.target.value)} required className={`${INPUT} min-h-[44px]`}>
          <option value="">Pick your state</option>
          {US_STATE_CODES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div>
        <label className={LABEL} htmlFor="biz-zone">Time zone</label>
        <select id="biz-zone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)} className={`${INPUT} min-h-[44px]`}>
          {timeZoneChoices(deviceZone).map((z) => <option key={z} value={z}>{timeZoneName(z)}</option>)}
        </select>
      </div>
      {field('biz-phone', 'Business phone', phone, setPhone, BUSINESS_TEXT.phone, { type: 'tel', autoComplete: 'tel' })}
      {field('biz-person', 'Your name', yourName, setYourName, BUSINESS_TEXT.personName, { autoComplete: 'name' })}
      {field('biz-role', 'Your role', role, setRole, BUSINESS_TEXT.role)}
      <label className="flex min-h-[44px] items-start gap-3 text-[15px] font-bold text-brown">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-6 w-6 shrink-0 accent-brown" />
        <span>I’m authorized to act for this business and agree to the <Link href="/terms#business-listings" className="underline underline-offset-2">listing terms</Link></span>
      </label>
      <p className="text-[14px] font-extrabold text-brown-mid">We keep your name and role for GoDoggyDate’s review. See our <Link href="/privacy" className="underline underline-offset-2">Privacy Policy</Link>.</p>
      <FormError>{error}</FormError>
      <button type="submit" disabled={sending} className="btn-primary min-h-[48px] w-full disabled:opacity-50">{sending ? 'Sending…' : 'List my business'}</button>
    </form>
  );
}
