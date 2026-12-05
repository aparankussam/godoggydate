'use client';
// web/lib/swipeActions.ts
// A WOOF and a skip, as the deck and Today's drop both record them.

import { trackEvent, trackFirstTime } from './analytics';
import { deletePass, recordSwipe } from './matching';
import { forgetPass, recordDemoSwipeLocally, rememberSwipe } from './discover';
import { showUndoToast } from './undoToast';

interface SwipedDog {
  id: string;
  name: string;
  ownerId?: string;
  firestoreId?: string;
  isDemo?: boolean;
  compat: { score: number };
}

interface SwipeContext { currentUserId: string; currentDogId: string; via?: 'drop' }

export const LIKE_FAILED = 'That like didn’t save — check your connection and try again.';
export const PASS_FAILED = 'That skip didn’t save — check your connection and try again.';

// Module level: the offer outlives whatever raised it (passing the last card unmounts it).
let dismissOffer: (() => void) | null = null;
export function dismissPassUndo(): void {
  dismissOffer?.();
  dismissOffer = null;
}

function trackSwipe(action: 'like' | 'pass', dog: SwipedDog, { currentUserId, via }: SwipeContext) {
  trackEvent('swipe_action', {
    action,
    dog_id: dog.firestoreId ?? dog.id,
    compatibility_score: dog.compat.score,
    ...(action === 'like' ? { is_demo: Boolean(dog.isDemo) } : {}),
    ...(via ? { via } : {}),
  });
  // Once per account (not per session): the activation funnel counts the first
  // swipe ever, not one per visit.
  trackFirstTime(currentUserId, 'first_swipe', 'first_swipe', { action });
}

/** Throws when the write fails; the dog is then free to be dealt again. */
export async function likeDog(dog: SwipedDog, ctx: SwipeContext): Promise<{ matchId: string | null }> {
  dismissPassUndo(); // Undo is for passes only: none left on screen after a WOOF.
  trackSwipe('like', dog, ctx);
  // Demo/seed profiles exist only to preview the feed — they have no owning
  // account, so a like can never become a match. Skip the write but remember it
  // locally so the demo dog doesn't reappear on reload.
  if (dog.isDemo) {
    recordDemoSwipeLocally(dog.firestoreId ?? dog.id);
    return { matchId: null };
  }
  const targetUserId = dog.ownerId ?? dog.id;
  // Keeps the dog out of the deck for this session without re-reading history.
  rememberSwipe(ctx.currentUserId, targetUserId, 'like');
  try {
    const result = await recordSwipe({
      currentUserId: ctx.currentUserId,
      currentDogId: ctx.currentDogId,
      targetUserId,
      targetDogId: dog.firestoreId ?? dog.id,
      action: 'like',
    });
    return { matchId: result.isMatch && result.matchId ? result.matchId : null };
  } catch (error) {
    forgetPass(ctx.currentUserId, targetUserId);
    throw error;
  }
}

/** Resolves to whether the pass was saved; a failed write is non-blocking. */
export function passDog<T extends SwipedDog>(
  dog: T,
  ctx: SwipeContext,
  { blocked = false, onRestore }: { blocked?: boolean; onRestore?: (dog: T) => void } = {},
): Promise<boolean> {
  trackSwipe('pass', dog, ctx);
  if (dog.isDemo) {
    recordDemoSwipeLocally(dog.firestoreId ?? dog.id);
    return Promise.resolve(true);
  }

  const { currentUserId, currentDogId } = ctx;
  const targetUserId = dog.ownerId ?? dog.id;
  rememberSwipe(currentUserId, targetUserId, blocked ? 'block' : 'pass');
  const saved = recordSwipe({
    currentUserId,
    currentDogId,
    targetUserId,
    targetDogId: dog.firestoreId ?? dog.id,
    action: 'pass',
  }).then(() => true, () => false);

  // A block has its own Undo (unblock), and a blocked dog must not come back.
  if (blocked) {
    dismissPassUndo();
  } else if (onRestore) {
    dismissOffer = showUndoToast({
      message: `Skipped ${dog.name}`,
      doneMessage: `${dog.name} is back.`,
      failedMessage: `Couldn’t undo. ${dog.name} is still skipped.`,
      durationMs: 6000,
      placement: 'top',
      onAction: async () => {
        // Wait out an in-flight write. If it failed there is nothing to delete.
        if (await saved) await deletePass(currentUserId, targetUserId);
        forgetPass(currentUserId, targetUserId);
        onRestore(dog);
      },
    });
  }
  return saved;
}
