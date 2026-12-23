'use client';
// web/components/AiToolsSwitch.tsx
// "AI tools with Google Gemini": shows the owner's yes to the AI tools and lets
// them take it back (mirrors the third row of mobile/components/PrivacySwitches.tsx).
// On asks the same question the tools ask; off deletes
// users/{uid}/private/aiConsent, so every /api/ai route refuses again
// (web/lib/aiGuard.ts).

import { useEffect, useState } from 'react';
import { AI_PROVIDER, ensureAiConsent, readAiConsent, withdrawAiConsent } from '../lib/aiConsent';

export default function AiToolsSwitch() {
  // null until the saved answer is read, so the switch never shows a guess.
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    readAiConsent()
      .then((value) => { if (!cancelled) setAllowed(value); })
      .catch(() => { if (!cancelled) setError('This setting didn’t load. Check your connection and open Settings again.'); });
    return () => { cancelled = true; };
  }, []);

  async function toggle() {
    if (allowed === null || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (allowed) {
        await withdrawAiConsent();
        setAllowed(false);
      } else {
        setAllowed(await ensureAiConsent());
      }
    } catch (err) {
      console.error('Could not save the AI setting', err);
      setError('That didn’t save. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card rounded-[1.8rem] px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p id="ai-tools-switch-label" className="text-sm font-bold text-brown">
            AI tools with {AI_PROVIDER}
          </p>
          <p id="ai-tools-switch-help" className="mt-0.5 text-[13px] font-extrabold leading-snug text-brown-mid">
            {allowed
              ? `On. The AI tools (Roast, Texts, Letter, Apology, Review and Fill in from photos) can send your dog’s Pupfile details and photos to ${AI_PROVIDER}. Turn this off any time.`
              : `Off. Nothing goes to ${AI_PROVIDER}. An AI tool asks before it runs.`}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={allowed === true}
          aria-labelledby="ai-tools-switch-label"
          aria-describedby="ai-tools-switch-help"
          disabled={allowed === null || saving}
          onClick={toggle}
          className="flex h-11 w-16 shrink-0 items-center justify-center disabled:opacity-60"
        >
          <span
            aria-hidden="true"
            className={`relative block h-8 w-14 rounded-full transition-colors ${allowed ? 'bg-brown' : 'bg-cream-dark'} border-2 border-brown`}
          >
            <span
              className={`absolute top-1 h-6 w-6 rounded-full border-2 border-brown ${allowed ? 'bg-cream left-7' : 'bg-brown left-1'} transition-all`}
            />
          </span>
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-[13px] font-black text-brown">{error}</p>}
    </div>
  );
}
