// Apple Maps Server API, for Sniff Spots. Apple's license bars storing map data
// (Place IDs excepted), so what comes back is used and dropped: never save a
// name, address or coordinates, and never put one in a log or an error. That is
// why errors here carry the endpoint and status only, never the request URL.
// fetch and the key are handed in, so tests fake Apple.
//
// Not yet checked against live responses (no key exists): which fields come
// back, and that a resultTypeFilter=Poi search never returns a bare address.

import * as crypto from 'crypto';
import { placeNameSlug } from './placeKeys';

const BASE = 'https://maps-api.apple.com';
const TIMEOUT_MS = 8000;
/** How far a listing may be from where the device (or Apple's own id lookup) put it. */
const SAME_PLACE_METERS = 100;

export interface BusinessQuery { name: string; address: string; lat: number; lng: number }
export interface PlaceDetails { name: string; address: string; lat: number; lng: number }
export type VerifiedPlace = PlaceDetails & { /** Every id Apple knows it by, the current one first. */ ids: string[] };

/** Awaited before each request to Apple; throwing stops that request. */
export type BeforeCall = () => Promise<void>;

export interface AppleMaps {
  /** The business listing behind a Place ID, or behind a name and location on
   *  devices without one. Null when Apple lists no business there. Throws when
   *  Apple can't be asked. */
  lookupBusiness(pick: { placeId?: string; query?: BusinessQuery }, beforeCall?: BeforeCall): Promise<VerifiedPlace | null>;
  placeDetails(placeId: string, beforeCall?: BeforeCall): Promise<PlaceDetails | null>;
}

export interface AppleCredentials { teamId: string; keyId: string; privateKey: string }

interface ApplePlace extends PlaceDetails { id: string; ids: string[] }

function toPlace(raw: unknown): ApplePlace | null {
  const p = (raw ?? {}) as { id?: unknown; alternateIds?: unknown; name?: unknown; formattedAddressLines?: unknown; coordinate?: { latitude?: unknown; longitude?: unknown } };
  const lat = p.coordinate?.latitude;
  const lng = p.coordinate?.longitude;
  const lines = Array.isArray(p.formattedAddressLines) ? p.formattedAddressLines.filter((l) => typeof l === 'string' && l) : [];
  if (typeof p.id !== 'string' || !p.id || typeof p.name !== 'string' || !p.name || typeof lat !== 'number' || typeof lng !== 'number' || !lines.length) return null;
  const alternates = Array.isArray(p.alternateIds) ? p.alternateIds.filter((i): i is string => typeof i === 'string' && !!i) : [];
  return { id: p.id, ids: [p.id, ...alternates], name: p.name, address: lines.join(', '), lat, lng };
}

function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return Math.hypot(x, (b.lat - a.lat) * rad) * 6_371_000;
}

// A name with no latin letters has an empty slug: compare it as typed.
const nameKey = (name: string) => placeNameSlug(name) || name.trim().toLowerCase();

export function makeAppleMaps(deps: { fetchFn?: typeof fetch; credentials: () => AppleCredentials }): AppleMaps {
  let cached: { token: string; untilMs: number } | null = null;

  function signedKey(): string {
    const { teamId, keyId, privateKey } = deps.credentials();
    if (!teamId || !keyId || !privateKey) throw new Error('Apple Maps key is not set');
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const iat = Math.floor(Date.now() / 1000);
    const unsigned = `${part({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${part({ iss: teamId, iat, exp: iat + 300, scope: 'server_api' })}`;
    const signature = crypto.sign('sha256', Buffer.from(unsigned), { key: privateKey.replace(/\\n/g, '\n'), dsaEncoding: 'ieee-p1363' });
    return `${unsigned}.${signature.toString('base64url')}`;
  }

  async function request(url: string, bearer: string, endpoint: string, beforeCall?: BeforeCall) {
    await beforeCall?.();
    try {
      return await (deps.fetchFn ?? fetch)(url, { headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      // The original error can quote the URL, which holds the searched name and location.
      throw new Error(`Apple Maps unreachable (${endpoint})`);
    }
  }

  // A parse error quotes the body, which is map data.
  const read = (response: Response, endpoint: string): Promise<unknown> =>
    response.json().catch(() => { throw new Error(`Apple Maps sent an unreadable answer (${endpoint})`); });

  async function accessToken(beforeCall?: BeforeCall): Promise<string> {
    if (cached && Date.now() < cached.untilMs) return cached.token;
    const response = await request(`${BASE}/v1/token`, signedKey(), 'token', beforeCall);
    if (!response.ok) throw new Error(`Apple Maps ${response.status} (token)`);
    const body = (await read(response, 'token')) as { accessToken?: string; expiresInSeconds?: number };
    if (!body.accessToken) throw new Error('Apple Maps sent no access token');
    cached = { token: body.accessToken, untilMs: Date.now() + (Number(body.expiresInSeconds ?? 0) - 60) * 1000 };
    return body.accessToken;
  }

  /** The JSON body, or null for a status listed in `absent`. */
  async function get(path: string, endpoint: string, beforeCall?: BeforeCall, absent: number[] = []): Promise<unknown> {
    const response = await request(`${BASE}${path}`, await accessToken(beforeCall), endpoint, beforeCall);
    if (absent.includes(response.status)) return null;
    if (response.status === 401) cached = null;
    if (!response.ok) throw new Error(`Apple Maps ${response.status} (${endpoint})`);
    return read(response, endpoint);
  }

  const place = async (id: string, beforeCall?: BeforeCall) =>
    toPlace(await get(`/v1/place/${encodeURIComponent(id)}`, 'place', beforeCall, [400, 404]));

  async function businessesNamed(name: string, at: { lat: number; lng: number }, beforeCall?: BeforeCall): Promise<ApplePlace[]> {
    const params = new URLSearchParams({ q: name, searchLocation: `${at.lat},${at.lng}`, resultTypeFilter: 'Poi' });
    const body = (await get(`/v1/search?${params}`, 'search', beforeCall)) as { results?: unknown[] };
    return (body.results ?? []).map(toPlace).filter((p): p is ApplePlace => p !== null);
  }

  return {
    async lookupBusiness({ placeId, query }, beforeCall) {
      // /v1/place answers for houses too, so a listing counts only when a
      // business-only search also finds it.
      const known = placeId ? await place(placeId, beforeCall) : null;
      const near = placeId ? known : query;
      if (!near) return null;
      const knownIds = known ? [placeId as string, ...known.ids] : [];
      const results = await businessesNamed(near.name, near, beforeCall);
      const match = results.find((r) => r.ids.some((id) => knownIds.includes(id)))
        ?? results
          .filter((r) => nameKey(r.name) === nameKey(near.name) && metersBetween(r, near) <= SAME_PLACE_METERS)
          .sort((a, b) => metersBetween(a, near) - metersBetween(b, near))[0];
      if (!match) return null;
      return { ids: [...new Set([...match.ids, ...knownIds])], name: match.name, address: match.address, lat: match.lat, lng: match.lng };
    },
    async placeDetails(placeId, beforeCall) {
      const found = await place(placeId, beforeCall);
      return found && { name: found.name, address: found.address, lat: found.lat, lng: found.lng };
    },
  };
}
