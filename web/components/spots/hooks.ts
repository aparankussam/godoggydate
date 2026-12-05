'use client';
// web/components/spots/hooks.ts
// What the Sniff Spots screens watch.

import { useCallback, useEffect, useState } from 'react';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../lib/blocks';
import { lookupSpots, topHowl, watchVote, type PlaceInfo } from '../../lib/spots';
import { spotVoteId, type Spot, type SpotVote } from '../../../shared/spots';

/** A live Firestore read. `value` is undefined until it arrives. */
export function useWatch<T>(
  key: string, watch: (next: (value: T) => void, fail: (error: Error) => void) => () => void,
): { value: T | undefined; failed: boolean; retry: () => void } {
  const [state, setState] = useState<{ key: string; value?: T; failed: boolean }>({ key, failed: false });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    setState((s) => ({ key, value: s.key === key ? s.value : undefined, failed: false }));
    return watch(
      (value) => setState({ key, value, failed: false }),
      (error) => { console.warn('Sniff Spots read failed:', error.name); setState({ key, failed: true }); },
    );
    // `watch` is a new function each render; `key` says what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
  const current = state.key === key;
  return { value: current ? state.value : undefined, failed: current && state.failed, retry: useCallback(() => setVersion((v) => v + 1), []) };
}

/** The member's own vote on a business: undefined while reading, null when none. */
export function useMyVote(uid: string, spotId: string): SpotVote | null | undefined {
  const voteId = spotVoteId(uid, spotId);
  return useWatch<SpotVote | null>(voteId, (next, fail) => watchVote(voteId, next, fail)).value;
}

/** Everyone hidden from this member; null until read, so nothing unfiltered shows. */
export function useBlocked(uid: string): Set<string> | null {
  const [blocked, setBlocked] = useState<Set<string> | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const onBlocks = () => { setBlocked(null); setVersion((v) => v + 1); };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);
  useEffect(() => {
    let active = true;
    void getBlockedUserIds(uid).then((ids) => { if (active) setBlocked(ids); });
    return () => { active = false; };
  }, [uid, version]);
  return blocked;
}

/** Names and addresses for the businesses on screen. An id missing from `found`
 *  is still loading, or `error` says Apple couldn't be asked. */
export function useSpotDetails(spots: Spot[]) {
  const [state, setState] = useState<{ found: Map<string, PlaceInfo | null>; error?: unknown }>({ found: new Map() });
  const [version, setVersion] = useState(0);
  const key = spots.map((s) => s.id).join(',');
  useEffect(() => {
    if (!spots.length) return undefined;
    let active = true;
    setState((s) => ({ found: s.found }));
    void lookupSpots(spots)
      .catch((error: unknown) => ({ found: new Map<string, PlaceInfo | null>(), error }))
      .then((result) => { if (active) setState(result); });
    return () => { active = false; };
    // A vote changes totals, not who the businesses are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
  return { ...state, retry: () => setVersion((v) => v + 1) };
}

/** The howl a list card quotes; null while reading, without one, or if the read fails. */
export function useTopHowl(spot: Spot, blocked: Set<string> | null): SpotVote | null {
  const [state, setState] = useState<{ id: string; howl: SpotVote | null }>({ id: spot.id, howl: null });
  useEffect(() => {
    if (!blocked || spot.howls === 0) { setState({ id: spot.id, howl: null }); return undefined; }
    let active = true;
    void topHowl(spot.id, blocked)
      .catch(() => { console.warn('Sniff Spots top howl unavailable'); return null; })
      .then((howl) => { if (active) setState({ id: spot.id, howl }); });
    return () => { active = false; };
  }, [spot.id, spot.howls, spot.wags, spot.growls, blocked]);
  // A howl by someone just blocked goes at once.
  return state.id === spot.id && state.howl && blocked && !blocked.has(state.howl.uid) ? state.howl : null;
}
