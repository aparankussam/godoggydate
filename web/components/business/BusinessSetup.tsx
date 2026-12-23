'use client';
// web/components/business/BusinessSetup.tsx
// Services, team, opening hours, details and time zone. Each section saves on
// its own, after the shared check for it passes. After a save its rows are taken
// from the stored business again, so new rows carry the ids the server gave them.
// The founder's page uses the same form, without the locks (`founder`).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { FormError, INPUT, LABEL } from '../neighbarkhood/formParts';
import ProfileGroup from '../ProfileGroup';
import { adminUpdateBusiness, updateBusiness, type AdminUpdateInput } from '../../lib/business';
import { placeErrorMessage } from '../../lib/places';
import { BUSINESS_CATEGORIES, BUSINESS_TEXT, formatClock, timeZoneChoices, timeZoneName, validateHours, validateServices, validateTeam } from '../../../shared/business';
import type { Business, BusinessService, BusinessTeamMember, DayHours, WeekHours } from '../../../shared/business';
import { PLACE_CATEGORIES, type PlaceCategory } from '../../../shared/places';
import { US_STATE_CODES } from '../../../shared/profileInput';

const FIELD = `${INPUT} min-h-[44px]`;
const MINUTES = [15, 30, 45, 60, 90, 120, 180, 240];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const dollars = (c: number | null) => (c === null ? '' : c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));

interface ServiceRow { id: string; name: string; minutes: number; price: string; bookable: boolean; active: boolean }
const serviceRows = (services: BusinessService[]): ServiceRow[] => services.map((s) => ({ id: s.id, name: s.name, minutes: s.minutes, price: dollars(s.priceFromCents), bookable: s.bookable, active: s.active }));
const weekOf = (b: Business): DayHours[] => (b.hours.length === 7 ? b.hours : Array<DayHours>(7).fill(null));
/** Text the way the server stores it. */
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
const detailsOf = (b: Business) => ({ name: b.name, about: b.about, phone: b.phone, addressLine: b.addressLine, city: b.city, state: b.state, category: b.category });

/** One section: a heading, its fields, a Save that stays off until `typed` (the fields as text) differs from `stored`. */
function Section({ title, typed, stored, save, children }: { title: string; typed: string; stored: string; save: () => Promise<void>; children: ReactNode }) {
  const dirty = typed !== stored;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const busy = useRef(false);
  const last = useRef({ stored, dirty });
  useEffect(() => { if (dirty) setNote(''); }, [dirty]);
  useEffect(() => {
    const before = last.current;
    last.current = { stored, dirty };
    // Someone else's change is about to replace what was typed here (after a save of our own the note says Saved).
    if (before.stored !== stored && before.dirty && dirty && !busy.current && note !== 'Saved') {
      setNote('This just changed somewhere else, so what you typed here is gone. Check it, then type it again.');
    }
  }, [stored, dirty, note]);
  async function run() {
    if (busy.current) return;
    busy.current = true; setSending(true); setError(null); setNote('');
    try { await save(); setNote('Saved'); }
    catch (failure) { setError(placeErrorMessage(failure, 'That didn’t go through. Check your connection and try again.')); }
    busy.current = false; setSending(false);
  }
  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-display text-[20px] leading-none text-brown">{title}</h2>
      {children}
      <FormError>{error}</FormError>
      <p aria-live="polite" className="text-[14px] font-extrabold text-brown-mid">{note}</p>
      <button type="button" disabled={sending || !dirty} onClick={() => void run()} className="btn-primary min-h-[48px] w-full disabled:opacity-50">{sending ? 'Saving…' : 'Save'}</button>
    </section>
  );
}

// This project's tsconfig isn't strict, so a failed check doesn't narrow by itself.
const value = <T,>(c: { ok: boolean }): T => {
  if (!c.ok) throw new Error((c as unknown as { message: string }).message);
  return (c as unknown as { value: T }).value;
};

const REMOVE = 'btn-secondary min-h-[44px] px-4 text-sm';
const HINT = 'text-[14px] font-extrabold text-brown-mid';

export default function BusinessSetup({ business, onUnsaved, founder }: {
  business: Business; onUnsaved?: (unsaved: boolean) => void;
  /** `notified`: the business has notifications on. `reload` fetches the listing again after a save. */
  founder?: { notified: boolean; reload: () => Promise<void> };
}) {
  const id = business.id;
  const live = business.status === 'live';
  const locked = !founder && (live || business.status === 'suspended');
  const [saving, setSaving] = useState(false);
  const [services, setServices] = useState(() => serviceRows(business.services));
  const [team, setTeam] = useState(business.team);
  const [hours, setHours] = useState(() => weekOf(business));
  const [details, setDetails] = useState(() => detailsOf(business));
  const [zone, setZone] = useState(business.timeZone);
  const [changingZone, setChangingZone] = useState(false);

  // Take each section's rows from the stored business again whenever they change.
  const storedServices = JSON.stringify(serviceRows(business.services)), storedTeam = JSON.stringify(business.team);
  const storedHours = JSON.stringify(weekOf(business)), storedDetails = JSON.stringify(detailsOf(business));
  useEffect(() => setServices(JSON.parse(storedServices)), [storedServices]);
  useEffect(() => setTeam(JSON.parse(storedTeam)), [storedTeam]);
  useEffect(() => setHours(JSON.parse(storedHours)), [storedHours]);
  useEffect(() => setDetails(JSON.parse(storedDetails)), [storedDetails]);
  useEffect(() => setZone(business.timeZone), [business.timeZone]);

  // "Send again" must not go out while a fix is typed but not saved.
  const unsaved = JSON.stringify(services) !== storedServices || JSON.stringify(team) !== storedTeam
    || JSON.stringify(hours) !== storedHours || JSON.stringify(details) !== storedDetails || zone !== business.timeZone;
  useEffect(() => { onUnsaved?.(unsaved); return () => onUnsaved?.(false); }, [unsaved, onUnsaved]);

  const send = async (fields: Omit<AdminUpdateInput, 'businessId' | 'updatedAtMs'>) => {
    if (!founder) { await updateBusiness({ businessId: id, ...fields }); return; }
    // The whole form waits: the next save has to be of the version this one leaves behind.
    setSaving(true);
    try { await adminUpdateBusiness({ businessId: id, updatedAtMs: business.updatedAtMs, ...fields }); }
    finally { await founder.reload(); setSaving(false); }
  };

  // Each save shows the fields as they will be stored: a space at the end, or 45.00 for 45, would still count as unsaved.
  async function saveServices() {
    const rows = services.map((s) => {
      const price = s.price.trim();
      if (price && !/^\d{1,5}(\.\d{1,2})?$/.test(price)) throw new Error('Enter a price in dollars, like 45 or 45.50, or leave it blank.');
      return { id: s.id, name: tidy(s.name), minutes: s.minutes, priceFromCents: price ? Math.round(Number(price) * 100) : null, bookable: s.bookable, active: s.active };
    });
    const next = value<BusinessService[]>(validateServices(rows));
    setServices(serviceRows(next));
    await send({ services: next });
  }
  async function saveTeam() {
    const next = value<BusinessTeamMember[]>(validateTeam(team.map((m) => ({ ...m, name: tidy(m.name) }))));
    setTeam(next);
    await send({ team: next });
  }
  async function saveHours() {
    await send({ hours: value<WeekHours>(validateHours(hours)) });
  }
  async function saveDetails() {
    const next = { ...details, name: tidy(details.name), about: tidy(details.about), phone: tidy(details.phone), addressLine: tidy(details.addressLine), city: tidy(details.city) };
    setDetails(next);
    const { name, city, state, category, ...open } = next;
    await send({ ...open, ...(!locked && { name, city, state }), ...(founder && { category }) });
  }
  const text = (key: keyof typeof details, label: string, max: number, opts?: { area?: boolean; type?: string; readOnly?: boolean }) => (
    <div>
      <label className={LABEL} htmlFor={`d-${key}`}>{label}</label>
      {opts?.area
        ? <textarea id={`d-${key}`} rows={3} value={details[key]} maxLength={max} onChange={(e) => setDetails({ ...details, [key]: e.target.value })} className={INPUT} />
        : <input id={`d-${key}`} type={opts?.type} value={details[key]} maxLength={max} readOnly={opts?.readOnly} onChange={(e) => setDetails({ ...details, [key]: e.target.value })} className={`${FIELD} read-only:opacity-60`} />}
    </div>
  );
  const patchService = (i: number, p: Partial<ServiceRow>) => setServices(services.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const setDay = (i: number, d: DayHours) => setHours(hours.map((h, j) => (j === i ? d : h)));

  const work = (
    <>
      <Section title="Services" typed={JSON.stringify(services)} stored={storedServices} save={saveServices}>
        {services.length === 0 && <p className="text-[15px] font-bold text-brown-mid">No services yet.</p>}
        {services.map((s, i) => (
          <div key={i} className="space-y-2 rounded-2xl border-2 border-brown p-3">
            <label className={LABEL} htmlFor={`s-name-${i}`}>Service name</label>
            <input id={`s-name-${i}`} value={s.name} maxLength={BUSINESS_TEXT.serviceName} onChange={(e) => patchService(i, { name: e.target.value })} className={FIELD} />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={LABEL} htmlFor={`s-min-${i}`}>Minutes</label>
                <select id={`s-min-${i}`} value={s.minutes} onChange={(e) => patchService(i, { minutes: Number(e.target.value) })} className={FIELD}>
                  {(MINUTES.includes(s.minutes) ? MINUTES : [s.minutes, ...MINUTES]).map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className={LABEL} htmlFor={`s-price-${i}`}>From price ($)</label>
                <input id={`s-price-${i}`} inputMode="decimal" value={s.price} placeholder="Optional" onChange={(e) => patchService(i, { price: e.target.value })} className={FIELD} />
              </div>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0 flex-1">
                <label className={LABEL} htmlFor={`s-book-${i}`}>How owners get it</label>
                <select id={`s-book-${i}`} value={s.bookable ? 'book' : 'call'} onChange={(e) => patchService(i, { bookable: e.target.value === 'book' })} className={FIELD}>
                  <option value="book">Book</option>
                  <option value="call">Call us</option>
                </select>
              </div>
              <button type="button" aria-label={`Remove ${s.name || 'service'}`} onClick={() => setServices(services.filter((_, j) => j !== i))} className={REMOVE}>Remove</button>
            </div>
          </div>
        ))}
        <button type="button" onClick={() => setServices([...services, { id: '', name: '', minutes: 60, price: '', bookable: true, active: true }])} className="chip min-h-[44px] px-4">Add a service</button>
      </Section>

      <Section title="Team" typed={JSON.stringify(team)} stored={storedTeam} save={saveTeam}>
        {team.length === 0 && <p className="text-[15px] font-bold text-brown-mid">No team members yet. Add one if requests should go to a person.</p>}
        {team.map((m, i) => (
          <div key={i} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <label className={LABEL} htmlFor={`t-name-${i}`}>Team member name</label>
              <input id={`t-name-${i}`} value={m.name} maxLength={BUSINESS_TEXT.teamName} onChange={(e) => setTeam(team.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={FIELD} />
            </div>
            <button type="button" aria-label={`Remove ${m.name || 'team member'}`} onClick={() => setTeam(team.filter((_, j) => j !== i))} className={REMOVE}>Remove</button>
          </div>
        ))}
        <button type="button" onClick={() => setTeam([...team, { id: '', name: '', active: true }])} className="chip min-h-[44px] px-4">Add a team member</button>
      </Section>

      <Section title="Opening hours" typed={JSON.stringify(hours)} stored={storedHours} save={saveHours}>
        {DAYS.map((day, i) => {
          const d = hours[i];
          return (
            <div key={day} className="space-y-1">
              <div className="flex min-h-[44px] items-center justify-between gap-2">
                <span className="text-[15px] font-black text-brown">{day}</span>
                <label className="flex min-h-[44px] items-center gap-2 text-[15px] font-bold text-brown">
                  <input type="checkbox" checked={!d} onChange={(e) => setDay(i, e.target.checked ? null : { open: '09:00', close: '17:00' })} className="h-6 w-6 accent-brown" />
                  Closed<span className="sr-only"> on {day}</span>
                </label>
              </div>
              {d && (
                <div className="grid grid-cols-2 gap-2">
                  <select aria-label={`${day} opens`} value={d.open} onChange={(e) => setDay(i, { ...d, open: e.target.value })} className={FIELD}>
                    {TIMES.map((t) => <option key={t} value={t}>{formatClock(t)}</option>)}
                  </select>
                  <select aria-label={`${day} closes`} value={d.close} onChange={(e) => setDay(i, { ...d, close: e.target.value })} className={FIELD}>
                    {TIMES.slice(1).map((t) => <option key={t} value={t}>{formatClock(t)}</option>)}
                  </select>
                </div>
              )}
            </div>
          );
        })}
      </Section>
    </>
  );
  const about = (
    <Section title="Details" typed={JSON.stringify(details)} stored={storedDetails} save={saveDetails}>
      {text('name', 'Business name', BUSINESS_TEXT.name, { readOnly: locked })}
      {founder && (
        <div>
          <label className={LABEL} htmlFor="d-category">Kind of business</label>
          <select id="d-category" value={details.category} disabled={live} onChange={(e) => setDetails({ ...details, category: e.target.value as PlaceCategory })} className={`${FIELD} disabled:opacity-60`}>
            {BUSINESS_CATEGORIES.map((c) => <option key={c} value={c}>{PLACE_CATEGORIES[c].label}</option>)}
          </select>
          {live && <p className={HINT}>To change this, suspend the listing first.</p>}
        </div>
      )}
      {text('about', 'About', BUSINESS_TEXT.about, { area: true })}
      {text('phone', 'Phone', BUSINESS_TEXT.phone, { type: 'tel' })}
      {text('addressLine', 'Address', BUSINESS_TEXT.addressLine)}
      {text('city', 'City', BUSINESS_TEXT.city, { readOnly: locked })}
      <div>
        <label className={LABEL} htmlFor="d-state">State</label>
        <select id="d-state" value={details.state} disabled={locked} onChange={(e) => setDetails({ ...details, state: e.target.value })} className={`${FIELD} disabled:opacity-60`}>
          {!US_STATE_CODES.includes(details.state) && <option value={details.state}>{details.state || 'Pick your state'}</option>}
          {US_STATE_CODES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {founder && <p className={HINT}>{founder.notified ? 'The business is notified of what you change.' : 'Their notifications are off, so tell them what you change.'}</p>}
      {locked && <p className={HINT}><Link href="/support" className="underline underline-offset-2">Ask GoDoggyDate</Link> to change your business name, city or state.</p>}
    </Section>
  );
  const clock = (
    <Section title="Time zone" typed={zone} stored={business.timeZone} save={async () => { await send({ timeZone: zone }); setChangingZone(false); }}>
      <p className="text-[15px] font-bold text-brown">Times are in {timeZoneName(business.timeZone)}</p>
      {changingZone ? (
        <div>
          <label className={LABEL} htmlFor="d-zone">Time zone</label>
          <select id="d-zone" value={zone} onChange={(e) => setZone(e.target.value)} className={FIELD}>
            {timeZoneChoices(business.timeZone).map((z) => <option key={z} value={z}>{timeZoneName(z)}</option>)}
          </select>
        </div>
      ) : (
        <button type="button" onClick={() => setChangingZone(true)} className="chip min-h-[44px] px-4">Change</button>
      )}
    </Section>
  );
  if (!founder) return <div className="space-y-5">{work}{about}{clock}</div>;
  return (
    <fieldset disabled={saving} className="min-w-0 space-y-5">
      {about}
      <ProfileGroup title="Services, team and hours">{work}{clock}</ProfileGroup>
    </fieldset>
  );
}
