import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '../../../../lib/firebaseAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import { claimAiBudget, guardAiRequest } from '../../../../lib/aiGuard';
import { trustedPhotoUrl } from '../../../../lib/trustedPhotoUrl';
import { resolveBreed } from '../../../../../shared/types/breeds';
import type { DogSize, DogVibeCheck, PlayStyle } from '../../../../../shared/types';
import { DOGTYPE_CODES, dogtypeByCode } from '../../../../../shared/dogtype';

// "Vibe Check" onboarding: 1-3 photos in, a finished profile out. This is the
// single highest-leverage AI feature in the Phase 0 build — it converts the
// app's biggest drop-off (a 15-field form before any payoff) into a moment
// that delivers real value at N=1, with zero other users required. See the
// research notes captured 2026-07-25 for the full rationale.
//
// Model: Google Gemini Flash. Chosen deliberately for the pre-seed stage —
// it has a genuine no-card free tier that comfortably covers soft-launch
// volume, and its vision + JSON-schema output is well suited to this bounded
// extraction (photo in → structured profile out). The quality bar this
// feature must clear is enforced downstream by sanitizeVibeCheck + the
// banned-phrase list, not by the model tier, so a Flash-class model is the
// right cost/quality point here. Revisit if this becomes a paid, high-volume
// surface.
//
// The exact model id is env-overridable so the free-tier model can be swapped
// (or bumped to a newer Flash) without a code change — set GEMINI_MODEL in the
// host env to override the default.
// Default bumped to a current model — 1.5/2.0 flash can 404 for newer keys, and
// this route has no fallback loop (Pet Twin does). Override with GEMINI_MODEL.
const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.6-flash';
const PROMPT_VERSION = 'v1';

const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5MB per photo, pre-base64
const MAX_BODY_BYTES = Math.ceil((MAX_PHOTOS * MAX_PHOTO_BYTES * 4) / 3) + 64 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const VALID_PLAY_STYLES: PlayStyle[] = [
  'loves fetch 🎾',
  'wrestling 🤼',
  'gentle play 🐾',
  'high-energy runner ⚡',
  'calm 🧘',
  'explorer 👃',
];

const VALID_SIZES: DogSize[] = ['S', 'M', 'L', 'XL'];

// Gen Z/Alpha antipattern from the research: advertising the AI, and
// content-farm phrasing ("furry friend", "pawsome", "whether you're X or Y")
// read as slop and are worse than the plain form they replace.
const BANNED_PHRASES = [
  'furry friend',
  'pawsome',
  'fur baby',
  'best friend forever',
  'tail-wagging',
  "whether you're",
  'unleash',
  'paw-some',
];

interface VibeCheckRequestPhoto {
  dataUri: string; // "data:image/jpeg;base64,...."
}

// Only this project's Firebase Storage download URLs are ever fetched
// server-side (see lib/trustedPhotoUrl), and only ones read out of the caller's
// OWN dog doc — see loadStoredPhotoParts. The client is never trusted to name a
// URL: that would be a straightforward SSRF (the server would fetch any address
// an attacker put in the body, including cloud metadata endpoints and internal
// hosts).

/** Builds Gemini image parts from the photos ALREADY stored on the caller's
 *  own dog doc.
 *
 *  Why this exists: DogProfileForm could only ever run a Vibe Check on photos
 *  still held in memory as File objects (it gated on `photos.some(p => p.file)`
 *  and filtered `photos.filter(p => p.file)`). Any dog whose photos were
 *  already uploaded — i.e. every existing user, including the founder's own —
 *  could never generate one, which is why archetypes were blank across the app.
 *
 *  Fetching happens here on the server rather than in the browser on purpose:
 *  the Storage bucket is not CORS-configured for this origin, so a client-side
 *  fetch of the same URLs fails outright (the same trap already hit by
 *  DogTradingCard's crossOrigin attribute). The server has no CORS constraint.
 *
 *  The URL list comes from Firestore under the caller's uid, never from the
 *  request body, so a caller can only ever cause a fetch of their own photos. */
// Deliberately NOT a discriminated union: this project builds with
// `strict: false`, under which TS does not reliably narrow one, and a silent
// narrowing failure here would be a compile error at best and a wrong branch
// at worst. `error` present === failure.
interface StoredPhotoResult {
  parts: Array<Record<string, unknown>>;
  count: number;
  error?: string;
  status?: number;
}

function storedPhotoFailure(error: string, status: number): StoredPhotoResult {
  return { parts: [], count: 0, error, status };
}

async function loadStoredPhotoParts(uid: string): Promise<StoredPhotoResult> {
  const snap = await getAdminDb().doc(`dogs/${uid}`).get();
  if (!snap.exists) {
    return storedPhotoFailure('No dog profile to read photos from', 404);
  }
  const stored = snap.data()?.photos;
  const urls: string[] = (Array.isArray(stored) ? stored : [])
    .filter((p: unknown): p is string => typeof p === 'string' && p.trim() !== '' && !p.startsWith('_'))
    .slice(0, MAX_PHOTOS);

  if (urls.length === 0) {
    return storedPhotoFailure('Add at least one photo first', 400);
  }

  const parts: Array<Record<string, unknown>> = [];
  for (const url of urls) {
    // Defense in depth: even though these came from our own Firestore doc, a
    // compromised/legacy doc must not turn this into an open fetch proxy.
    const trusted = trustedPhotoUrl(url);
    if (!trusted) {
      return storedPhotoFailure('Stored photo is not in Firebase Storage', 422);
    }

    let res: Response;
    try {
      res = await fetch(trusted, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
    } catch (error) {
      console.error('vibe-check: stored photo fetch failed', error);
      return storedPhotoFailure('Could not read your saved photos — try again', 502);
    }
    if (!res.ok) {
      console.error('vibe-check: stored photo fetch status', res.status);
      return storedPhotoFailure('Could not read your saved photos — try again', 502);
    }

    const mimeType = (res.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!ALLOWED_MIME.has(mimeType)) {
      return storedPhotoFailure(`Unsupported photo type: ${mimeType || 'unknown'}`, 400);
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_PHOTO_BYTES) {
      return storedPhotoFailure('Saved photo too large (max 5MB each)', 400);
    }

    parts.push({ inline_data: { mime_type: mimeType, data: buf.toString('base64') } });
  }

  return { parts, count: parts.length };
}

interface VibeCheckRequestBody {
  photos?: VibeCheckRequestPhoto[];
  /** Ignore `photos` and read the caller's already-uploaded photos from their
   *  own dog doc instead. The only path available to an existing user, whose
   *  photos live in Storage rather than in memory. */
  useStoredPhotos?: boolean;
  name?: string;
}

// Gemini responseSchema (OpenAPI subset). Deliberately shape-only: it pins the
// keys, types, and nesting but pushes value bounds (0-100 energy, max array
// lengths) into descriptions rather than schema constraints, because Gemini's
// schema support for numeric/array constraints is partial and an unsupported
// keyword can 400 the whole request. sanitizeVibeCheck below is the real
// enforcement layer — it clamps, filters, and rejects — so the schema only has
// to guarantee the model returns the right *shape*. `enum` on the simple
// string fields is well-supported and worth keeping for output quality.
const VIBE_CHECK_SCHEMA = {
  type: 'OBJECT',
  properties: {
    breedGuess: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Your best single breed or mix guess, e.g. "Labrador Retriever" or "Goldendoodle".' },
        confidence: { type: 'STRING', enum: ['low', 'medium', 'high'] },
      },
      required: ['name', 'confidence'],
    },
    sizeEstimate: { type: 'STRING', enum: ['S', 'M', 'L', 'XL'] },
    energyEstimate: { type: 'INTEGER', description: 'Guessed energy level from body language/build, 0=couch potato, 100=zoomies machine.' },
    playStyleGuesses: {
      type: 'ARRAY',
      description: 'Up to 3 play styles.',
      items: { type: 'STRING', enum: VALID_PLAY_STYLES },
    },
    temperamentGuesses: {
      type: 'ARRAY',
      description: 'Up to 4 short temperament words.',
      items: { type: 'STRING' },
    },
    bio: {
      type: 'STRING',
      description: "A 1-3 sentence bio written IN THE DOG'S VOICE (first person, as the dog). Specific and a little funny. Grounded in what you can actually see. Never generic pet-copy phrasing.",
    },
    archetype: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'A punchy 2-3 word named archetype, e.g. "Chaos Gremlin" or "Velvet Couch Potato". Specific to this dog, not generic.' },
        code: { type: 'STRING', description: 'A 4-letter code across energy/sociability/boldness/focus axes, e.g. "ESBF" style but with real letters you choose per axis.' },
        description: { type: 'STRING', description: 'One sentence explaining why this archetype fits THIS dog specifically, citing something visible in the photos.' },
      },
      required: ['name', 'code', 'description'],
    },
    heroPhotoIndex: { type: 'INTEGER', description: 'Index (0-based) of the best photo for a swipe-card hero image — clearest face, good lighting, dog is the clear subject.' },
    basis: {
      type: 'STRING',
      description: 'Internal only, never shown to the user: 1 sentence on what in the photos/input you actually reasoned from, for prompt QA.',
    },
  },
  required: ['breedGuess', 'bio', 'archetype', 'basis'],
};

const SYSTEM_PROMPT = `You are generating a dog's profile for GoDoggyDate, a playdate-matching app. You will be shown 1-3 real photos of a real dog and must return JSON matching the required schema with your best read.

Ground rules:
- Only describe what is visibly true in the photos. Never invent facts you can't see.
- Never diagnose a health condition, never call a dog "aggressive," "dangerous," or "reactive" — describe observable posture/body language only if directly relevant, and default to warm/neutral framing.
- Never use generic pet-copy phrasing. Banned phrases (do not use, in any form): ${BANNED_PHRASES.join(', ')}.
- The archetype name must NOT be, or contain, any of these reserved Dogtype names (they are a separate personality system): ${DOGTYPE_CODES.map((c) => dogtypeByCode(c)?.name).filter(Boolean).join(', ')}. Invent something fresh instead.
- The bio and archetype are the highlight — make them specific, a little funny, and grounded in real details from the photo (coloring, ear shape, expression, pose), not generic dog-owner cliché.
- If the photos are unclear, low quality, or don't clearly show a dog, still do your best with lower confidence values rather than refusing.
- Breed guessing is a trust-sensitive area for owners of mixes and rescues — always frame it as a guess (the confidence field exists for this reason), never as certain fact.`;

function sanitizeVibeCheck(raw: unknown, photoCount: number): DogVibeCheck | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  const breedGuessRaw = r.breedGuess as Record<string, unknown> | undefined;
  const breedName = typeof breedGuessRaw?.name === 'string' ? breedGuessRaw.name.trim() : '';
  const confidence = breedGuessRaw?.confidence;
  const breedConfidence: 'low' | 'medium' | 'high' =
    confidence === 'high' || confidence === 'medium' || confidence === 'low' ? confidence : 'low';

  const bio = typeof r.bio === 'string' ? r.bio.trim().slice(0, 400) : '';

  const archetypeRaw = r.archetype as Record<string, unknown> | undefined;
  const archetypeName = typeof archetypeRaw?.name === 'string' ? archetypeRaw.name.trim().slice(0, 40) : '';
  const archetypeCode = typeof archetypeRaw?.code === 'string' ? archetypeRaw.code.trim().slice(0, 8) : '';
  const archetypeDescription =
    typeof archetypeRaw?.description === 'string' ? archetypeRaw.description.trim().slice(0, 240) : '';

  // Required fields — if any of these are missing, the whole generation is
  // unusable and the caller should fall back to the plain manual form.
  if (!breedName || !bio || !archetypeName || !archetypeCode || !archetypeDescription) {
    return null;
  }

  const lowerBio = bio.toLowerCase();
  if (BANNED_PHRASES.some((p) => lowerBio.includes(p))) {
    return null; // Force a retry/fallback rather than shipping known-slop copy.
  }

  const sizeEstimate = VALID_SIZES.includes(r.sizeEstimate as DogSize) ? (r.sizeEstimate as DogSize) : undefined;

  const energyRaw = typeof r.energyEstimate === 'number' ? r.energyEstimate : undefined;
  const energyEstimate =
    energyRaw !== undefined ? Math.max(0, Math.min(100, Math.round(energyRaw))) : undefined;

  const playStyleGuesses = Array.isArray(r.playStyleGuesses)
    ? (r.playStyleGuesses as unknown[]).filter((s): s is PlayStyle => VALID_PLAY_STYLES.includes(s as PlayStyle)).slice(0, 3)
    : undefined;

  const temperamentGuesses = Array.isArray(r.temperamentGuesses)
    ? (r.temperamentGuesses as unknown[]).filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim().slice(0, 30)).slice(0, 4)
    : undefined;

  const heroPhotoIndexRaw = typeof r.heroPhotoIndex === 'number' ? Math.round(r.heroPhotoIndex) : undefined;
  const heroPhotoIndex =
    heroPhotoIndexRaw !== undefined && heroPhotoIndexRaw >= 0 && heroPhotoIndexRaw < photoCount
      ? heroPhotoIndexRaw
      : undefined;

  const basis = typeof r.basis === 'string' ? r.basis.trim().slice(0, 200) : '';

  return {
    breedGuess: { name: breedName, confidence: breedConfidence },
    sizeEstimate,
    energyEstimate,
    playStyleGuesses,
    temperamentGuesses,
    bio,
    archetype: { name: archetypeName, code: archetypeCode, description: archetypeDescription },
    heroPhotoIndex,
    basis,
  };
}

// ── Gemini response shapes (only the fields we read) ────────────────────────
interface GeminiPart {
  text?: string;
}
interface GeminiCandidate {
  content?: { parts?: GeminiPart[] };
  finishReason?: string;
}
interface GeminiResponse {
  candidates?: GeminiCandidate[];
  promptFeedback?: { blockReason?: string };
}

// finishReason values that mean the model declined / was filtered rather than
// produced a usable answer — surfaced to the user as "try different photos".
const BLOCKED_FINISH_REASONS = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION']);

// Per-uid rate limit so a single account can't loop-burn the shared Gemini
// free-tier quota — which would 429 the feature for EVERYONE. Enforced with an
// atomic transaction on a server-only state doc (Admin SDK bypasses rules, so no
// client can touch this counter): a short cooldown between calls plus a soft
// daily cap. Mirrors the pet-twin generation lock.
const VIBE_COOLDOWN_MS = 12 * 1000;
const VIBE_DAILY_CAP = 30;

async function reserveVibeCheckSlot(uid: string, nowMs: number): Promise<{ ok: boolean; retryAfterMs?: number }> {
  const ref = getAdminDb().doc(`dogs/${uid}/vibeCheckState/state`);
  return getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = (snap.exists ? snap.data() : null) ?? {};
    const lastAt = typeof data.lastAtMs === 'number' ? data.lastAtMs : 0;
    if (nowMs - lastAt < VIBE_COOLDOWN_MS) {
      return { ok: false, retryAfterMs: VIBE_COOLDOWN_MS - (nowMs - lastAt) };
    }
    const dayKey = new Date(nowMs).toISOString().slice(0, 10);
    const sameDay = data.dayKey === dayKey;
    const dayCount = sameDay && typeof data.dayCount === 'number' ? data.dayCount : 0;
    if (dayCount >= VIBE_DAILY_CAP) {
      return { ok: false, retryAfterMs: 60 * 60 * 1000 };
    }
    tx.set(ref, { lastAtMs: nowMs, dayKey, dayCount: dayCount + 1 }, { merge: true });
    return { ok: true };
  });
}

// Give the per-user slot back when the call was turned away before any model
// call, so the member isn't charged a try. The cooldown is cleared only if it is
// still this request's: a request that reserved since keeps its own.
async function refundVibeCheckSlot(uid: string, reservedAtMs: number): Promise<void> {
  const ref = getAdminDb().doc(`dogs/${uid}/vibeCheckState/state`);
  try {
    await getAdminDb().runTransaction(async (tx) => {
      const data = (await tx.get(ref)).data();
      if (data?.dayKey !== new Date(reservedAtMs).toISOString().slice(0, 10)) return;
      tx.set(ref, {
        ...(data.lastAtMs === reservedAtMs ? { lastAtMs: 0 } : {}),
        dayCount: FieldValue.increment(-1),
      }, { merge: true });
    });
  } catch {
    /* best effort */
  }
}

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization')?.trim() ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Missing Firebase ID token' }, { status: 401 });
  }
  const idToken = authHeader.slice('Bearer '.length).trim();

  let uid: string;
  let signInProvider: string | undefined;
  try {
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    uid = decoded.uid;
    signInProvider = decoded.firebase?.sign_in_provider;
  } catch (error) {
    console.error('vibe-check auth failed', error);
    return NextResponse.json({ error: 'Your sign-in has expired. Please sign out and back in, then try again.' }, { status: 401 });
  }

  const denied = await guardAiRequest(signInProvider, uid);
  if (denied) return denied;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('vibe-check: GEMINI_API_KEY not configured');
    return NextResponse.json({ error: 'Vibe Check is not configured yet' }, { status: 503 });
  }

  // Bounded before reading: 3 photos at 5 MB as base64 (about 4/3), plus a little JSON.
  const declared = Number(request.headers.get('content-length') ?? NaN);
  if (!Number.isFinite(declared) || declared > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Those photos are too large. Try smaller ones.' }, { status: 413 });
  }

  // Throttle before doing any expensive work so a burst can't drain the quota.
  const reservedAtMs = Date.now();
  const slot = await reserveVibeCheckSlot(uid, reservedAtMs);
  if (!slot.ok) {
    return NextResponse.json(
      { error: 'You’re going a little fast — give it a few seconds and try again.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((slot.retryAfterMs ?? 12000) / 1000)) } },
    );
  }

  // A request turned away before the model call gets its slot back, so a bad
  // photo doesn't cost the member a try.
  const refundAnd = async (response: NextResponse) => {
    await refundVibeCheckSlot(uid, reservedAtMs);
    return response;
  };

  let body: VibeCheckRequestBody;
  try {
    body = await request.json();
  } catch {
    return refundAnd(NextResponse.json({ error: 'Invalid request body' }, { status: 400 }));
  }

  const imageParts: GeminiPart[] = [];
  let photoCount: number;

  if (body?.useStoredPhotos) {
    // Existing-dog path: photos already live in Storage, so the server reads
    // them from the caller's own doc. See loadStoredPhotoParts.
    const loaded = await loadStoredPhotoParts(uid);
    if (loaded.error) {
      return refundAnd(NextResponse.json({ error: loaded.error }, { status: loaded.status ?? 500 }));
    }
    (imageParts as Array<Record<string, unknown>>).push(...loaded.parts);
    photoCount = loaded.count;
  } else {
    // Onboarding path: photos are still in memory in the browser and arrive
    // as data URIs.
    const photos = Array.isArray(body?.photos) ? body.photos : [];
    if (photos.length === 0 || photos.length > MAX_PHOTOS) {
      return refundAnd(NextResponse.json({ error: `Send 1-${MAX_PHOTOS} photos` }, { status: 400 }));
    }

    for (const photo of photos) {
      const dataUri = photo?.dataUri;
      const match = typeof dataUri === 'string' ? dataUri.match(/^data:([^;]+);base64,(.+)$/) : null;
      if (!match) {
        return refundAnd(NextResponse.json({ error: 'Each photo must be a base64 data URI' }, { status: 400 }));
      }
      const [, mimeType, base64Data] = match;
      if (!ALLOWED_MIME.has(mimeType)) {
        return refundAnd(NextResponse.json({ error: `Unsupported photo type: ${mimeType}` }, { status: 400 }));
      }
      // Rough size check without decoding: base64 is ~4/3 the byte size.
      if (base64Data.length * 0.75 > MAX_PHOTO_BYTES) {
        return refundAnd(NextResponse.json({ error: 'Photo too large (max 5MB each)' }, { status: 400 }));
      }
      // Gemini inline image part.
      (imageParts as Array<Record<string, unknown>>).push({
        inline_data: { mime_type: mimeType, data: base64Data },
      });
    }
    photoCount = photos.length;
  }

  const dogName = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';
  const promptText = dogName
    ? `This dog's name is ${dogName}. Generate the vibe check.`
    : 'Generate the vibe check.';

  // Last gate before the paid model call: the project-wide daily budget. Only a
  // call that really reaches the model spends it (see lib/aiGuard.ts), so the key
  // check, the per-user slot, body validation and photo loading all come first.
  const budgetDenied = await claimAiBudget();
  if (budgetDenied) {
    await refundVibeCheckSlot(uid, reservedAtMs);
    return budgetDenied;
  }

  let data: GeminiResponse;
  try {
    // API key goes in the x-goog-api-key header, never the URL — a query-string
    // secret can leak into access logs and proxies.
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [
            {
              role: 'user',
              parts: [...imageParts, { text: promptText }],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: VIBE_CHECK_SCHEMA,
            // gemini-3.6-flash spends part of maxOutputTokens "thinking" before
            // writing the answer (confirmed via direct API test: 304 thinking
            // tokens for a 2-sentence reply) and REJECTS thinkingConfig with a
            // 400 (tried disabling it, 2026-08-25 — don't reintroduce that
            // field). This route's existing 2048 cap already gives headroom;
            // left unchanged.
            maxOutputTokens: 2048,
            temperature: 1,
          },
        }),
      },
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('vibe-check: Gemini API error', res.status, errText.slice(0, 500));
      // 429 = quota/credits exhausted on the Gemini project. "Try again" is
      // actively wrong advice here: no amount of retrying clears it, only
      // topping up billing does, and a user hammering the button just burns
      // requests. Say it's unavailable rather than implying user error or a
      // transient blip. 503 (not 502) so it reads as "capacity", and the
      // client can distinguish it if it ever wants to hide the button.
      if (res.status === 429) {
        return NextResponse.json(
          { error: 'Vibe Check is temporarily unavailable — this one is on us, not you. Try again later.' },
          { status: 503 },
        );
      }
      // A rejected key / permission / model-not-found is a config problem, not a
      // transient blip — say so clearly (and distinctly from the "try again"
      // content failures below) so it's diagnosable. Shares GEMINI_API_KEY with
      // Pet Twin, so if this fires, that feature is down for the same reason.
      if ([400, 401, 403, 404].includes(res.status)) {
        return NextResponse.json(
          { error: 'Vibe Check isn’t set up correctly yet — please try again later. (Admin: check GEMINI_API_KEY / model.)' },
          { status: 502 },
        );
      }
      return NextResponse.json({ error: 'Vibe Check failed — try again' }, { status: 502 });
    }

    data = (await res.json()) as GeminiResponse;
  } catch (error) {
    console.error('vibe-check: Gemini API call failed', error);
    return NextResponse.json({ error: 'Vibe Check failed — try again' }, { status: 502 });
  }

  // Prompt-level block (whole request refused before generation).
  if (data.promptFeedback?.blockReason) {
    console.warn('vibe-check: prompt blocked', data.promptFeedback.blockReason);
    return NextResponse.json({ error: 'Could not read these photos — try different ones' }, { status: 422 });
  }

  const candidate = data.candidates?.[0];
  const finishReason = candidate?.finishReason;

  // Safety/filter decline — the equivalent of Claude's refusal stop reason.
  if (finishReason && BLOCKED_FINISH_REASONS.has(finishReason)) {
    console.warn('vibe-check: candidate blocked', finishReason);
    return NextResponse.json({ error: 'Could not read these photos — try different ones' }, { status: 422 });
  }

  // Truncated before the JSON closed — the response is unparseable, and the fix
  // is maxOutputTokens, not the prompt. Logged distinctly so the two failure
  // modes don't blur together.
  if (finishReason === 'MAX_TOKENS') {
    console.error('vibe-check: response truncated at maxOutputTokens');
    return NextResponse.json({ error: 'Vibe Check failed — try again' }, { status: 502 });
  }

  const rawText = (candidate?.content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('')
    .trim();
  if (!rawText) {
    console.error('vibe-check: empty Gemini response', JSON.stringify(candidate));
    return NextResponse.json({ error: 'Vibe Check failed — try again' }, { status: 502 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    console.error('vibe-check: Gemini output was not valid JSON', error, rawText.slice(0, 300));
    return NextResponse.json({ error: 'Vibe Check failed — try again' }, { status: 502 });
  }

  const vibeCheck = sanitizeVibeCheck(parsed, photoCount);
  if (!vibeCheck) {
    console.error('vibe-check: model output failed sanitization', JSON.stringify(parsed));
    return NextResponse.json({ error: 'Vibe Check failed — try again' }, { status: 502 });
  }

  // Confirm the breed guess resolves to something real in the matching
  // catalogue — this doesn't change what's stored (the guess is shown
  // as-is) but catches totally malformed output before it ships.
  const resolved = resolveBreed(vibeCheck.breedGuess.name);
  if (!resolved) {
    return NextResponse.json({ error: 'Vibe Check failed — try again' }, { status: 502 });
  }

  const aiProfile = {
    vibeCheck,
    model: GEMINI_MODEL,
    promptVersion: PROMPT_VERSION,
    generatedAt: Date.now(),
  };

  try {
    // merge:true is load-bearing — a plain set() here would silently wipe
    // every other field on the dog doc, exactly like the bug already found
    // and fixed in web/lib/auth.ts and mobile/lib/profile.ts this same week.
    await getAdminDb().doc(`dogs/${uid}`).set({ ai: aiProfile }, { merge: true });
  } catch (error) {
    console.error('vibe-check: failed to persist', error);
    return NextResponse.json({ error: 'Vibe Check generated but failed to save — try again' }, { status: 500 });
  }

  return NextResponse.json({ ai: aiProfile });
}
