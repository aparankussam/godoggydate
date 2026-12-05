'use client';
// web/components/PackDayAgree.tsx
// The house rules and the box that agrees to them. Nothing joins a Pack Day without it.

import { RulesSlip } from './PackDayFlyer';

export default function PackDayAgree({ accepted, onChange }: { accepted: boolean; onChange: (accepted: boolean) => void }) {
  return (
    <>
      <RulesSlip />
      <label className="flex min-h-[44px] cursor-pointer items-start gap-2 py-2.5 text-[15px] font-extrabold text-brown">
        <input type="checkbox" checked={accepted} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-5 w-5 accent-[#2A1F4A]" />
        <span>I&apos;ll follow these rules.</span>
      </label>
    </>
  );
}
