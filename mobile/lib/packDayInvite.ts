// mobile/lib/packDayInvite.ts
// Matches a host can invite to a Pack Day, and the invite itself, sent as a
// plain message into the match's existing chat. Mirrors web/lib/packDayInvite.ts.

import { checkContent } from '../../shared/contentFilter';
import { fetchMatches, sendMessage } from './matches';

export interface InvitableMatch {
  matchId: string;
  dogName: string;
  photo: string | null;
  activityAtMs: number;
}

// fetchMatches already leaves out blocked users and sorts newest activity first.
export async function fetchInvitableMatches(uid: string, max = 3): Promise<InvitableMatch[]> {
  try {
    const matches = await fetchMatches(uid);
    return matches
      .filter((m) => m.chatUnlocked)
      .slice(0, max)
      .map((m) => ({ matchId: m.id, dogName: m.dog.name, photo: m.dog.heroPhoto ?? null, activityAtMs: m.activityAt }));
  } catch {
    return [];
  }
}

export async function sendPackDayInvite({ matchId, uid, text }: { matchId: string; uid: string; text: string }): Promise<void> {
  if (!checkContent(text.trim()).ok) throw new Error('That message was blocked by the content filter.');
  await sendMessage(matchId, uid, text);
}
