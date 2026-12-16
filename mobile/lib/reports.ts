// mobile/lib/reports.ts
// Report or block someone from anywhere in the app: a Discover card, a
// matched dog's page, chat, or a Pack Day event. Apple guideline 1.2 expects
// both wherever another person's content appears, not only inside chat.
//
// Writes the same report documents as web/components/ReportProfileMenu.tsx:
// reports/{reporterId}_{targetUserId}_{ms}, create-only per firestore.rules,
// which onReportCreated forwards to the ops channel. Blocking happens first
// and on its own, so a failed report write never skips the block.

import { Alert } from 'react-native';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getFirebase } from './firebase';
import { blockUser } from './blocks';
import { trackEvent } from './analytics';
import { humanName } from '../../shared/safetyWording';

export type ReportReason = 'block' | 'spam' | 'inappropriate' | 'other';
/** Same cap as the website's report note. */
export const MAX_REPORT_NOTE_LENGTH = 500;
export type ReportSource = 'profile' | 'chat' | 'packday' | 'cityfeed' | 'place' | 'lost' | 'howl' | 'howlReply';

export interface ReportTarget {
  reporterId: string;
  targetUserId: string;
  source: ReportSource;
  /** Set when reporting from a match or chat, so the server keeps the thread as evidence. */
  matchId?: string;
  /** Set when reporting from a Pack Day event, so a moderator can see which one. */
  eventId?: string;
  /** One Pack Day chat message (with eventId), city reply (with postId), sighting (with lostAlertId) or howl reply (with voteId). */
  messageId?: string;
  /** Set when reporting a city feed post, so a moderator can see which one. */
  postId?: string;
  /** Set when reporting from a private chat, so the server keeps it as evidence. */
  chatId?: string;
  /** Set when reporting a place; targetUserId is then 'place'. */
  placeId?: string;
  /** Set when reporting a Sniff Spots howl or a reply under it. */
  voteId?: string;
  /** Set when reporting from a lost-dog alert. */
  lostAlertId?: string;
}

export type ReportOutcome = 'reported' | 'blocked' | 'blocked_report_failed' | 'failed';

export async function submitReport(target: ReportTarget, reason: ReportReason, note?: string): Promise<ReportOutcome> {
  if (!target.reporterId || !target.targetUserId || target.reporterId === target.targetUserId) {
    return 'failed';
  }

  if (reason === 'block') {
    try {
      await blockUser(target.reporterId, target.targetUserId);
    } catch (error) {
      console.warn('Block failed', error);
      return 'failed';
    }
  }

  try {
    const { db } = getFirebase();
    // Unique id per submission, so a repeat report is a create, never an update.
    await setDoc(doc(db, 'reports', `${target.reporterId}_${target.targetUserId}_${Date.now()}`), {
      reporterId: target.reporterId,
      targetUserId: target.targetUserId,
      ...(target.matchId ? { matchId: target.matchId } : {}),
      ...(target.eventId ? { eventId: target.eventId } : {}),
      ...(target.messageId ? { messageId: target.messageId } : {}),
      ...(target.postId ? { postId: target.postId } : {}),
      ...(target.chatId ? { chatId: target.chatId } : {}),
      ...(target.placeId ? { placeId: target.placeId } : {}),
      ...(target.voteId ? { voteId: target.voteId } : {}),
      ...(target.lostAlertId ? { lostAlertId: target.lostAlertId } : {}),
      reason,
      ...(note?.trim() ? { note: note.trim().slice(0, MAX_REPORT_NOTE_LENGTH) } : {}),
      source: target.source,
      createdAt: serverTimestamp(),
    });
    trackEvent('report_submitted', { reason, source: target.source });
    return reason === 'block' ? 'blocked' : 'reported';
  } catch (error) {
    console.warn('Report failed', error);
    return reason === 'block' ? 'blocked_report_failed' : 'failed';
  }
}

export interface ReportSheetOptions {
  /** The dog's name; the sheet words it as that dog's human. */
  name?: string;
  /** Runs after a successful block, e.g. to leave the screen or drop the card. */
  onBlocked?: () => void;
}

/** The standard safety sheet: report spam, report inappropriate, or block. */
export function openReportSheet(target: ReportTarget, options: ReportSheetOptions = {}): void {
  if (target.reporterId === target.targetUserId) return; // never on yourself

  const who = humanName(options.name);
  const failed = () => Alert.alert('That didn’t go through', 'Please check your connection and try again.');
  const blocked = () => Alert.alert('Blocked', 'You won’t see each other on GoDoggyDate any more.', [
    { text: 'OK', onPress: () => options.onBlocked?.() },
  ]);
  // Blocks only: the report just sent already tells ops about this person.
  const blockAfterReport = async () => {
    try {
      await blockUser(target.reporterId, target.targetUserId);
    } catch (error) {
      console.warn('Block failed', error);
      failed();
      return;
    }
    blocked();
  };
  const run = async (reason: ReportReason, note?: string) => {
    const outcome = await submitReport(target, reason, note);
    if (outcome === 'blocked' || outcome === 'blocked_report_failed') {
      blocked();
    } else if (outcome === 'reported') {
      Alert.alert(
        'Report sent',
        `Thanks for letting us know. We review every report within 24 hours.\n\nAlso block ${who || 'this person'}?`,
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Block', style: 'destructive', onPress: () => void blockAfterReport() },
        ],
      );
    } else {
      failed();
    }
  };

  Alert.alert(
    who ? `Report or block ${who}` : 'Report or block',
    'Reports are private. The other person isn’t told who reported them.',
    [
      { text: 'Report spam or fake profile', onPress: () => void run('spam') },
      { text: 'Report inappropriate behaviour', onPress: () => void run('inappropriate') },
      { text: 'Block', style: 'destructive', onPress: () => void run('block') },
      // Fourth on purpose: Android keeps the first three buttons, and Alert.prompt is iOS-only.
      {
        text: 'Report something else',
        onPress: () => Alert.prompt(
          'What happened?',
          'Optional. A person reads every report.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Send report', onPress: (text?: string) => void run('other', text) },
          ],
          'plain-text',
        ),
      },
      { text: 'Cancel', style: 'cancel' },
    ],
    // Android shows at most three buttons, so Cancel can be the one dropped;
    // tapping outside (or Back) must still be a way out that reports nothing.
    { cancelable: true },
  );
}
