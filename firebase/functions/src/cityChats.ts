// firebase/functions/src/cityChats.ts
// Removing a private chat (cityChats/{chatId} and its messages), shared by post
// delete, the hourly cleanup and account deletion. Like ./cityReplies it never
// imports firebase-admin or uses FieldValue sentinels, so the admin delete
// script can run it with its own copy of the library.

/** Deletes the chat and its messages. Ends it first, so a send racing the
 *  delete is refused instead of leaving an orphaned message. When its post
 *  still points at it, frees the pick so the poster isn't stuck on "claimed". */
export async function deleteCityChat(db: FirebaseFirestore.Firestore, chatId: string): Promise<void> {
  const chatRef = db.doc(`cityChats/${chatId}`);
  await db.runTransaction(async (tx) => {
    const chat = await tx.get(chatRef);
    if (!chat.exists) return;
    const postId = chat.get('postId');
    const postRef = typeof postId === 'string' && postId && !postId.includes('/') ? db.doc(`cityPosts/${postId}`) : null;
    const post = postRef ? await tx.get(postRef) : null;
    if (!chat.get('endedAtMs')) tx.update(chatRef, { endedAtMs: Date.now(), endedReason: 'closed' });
    if (post?.exists && post.get('chatId') === chatId) tx.update(post.ref, { pickedAtMs: 0, chatId: null });
  });
  await db.recursiveDelete(chatRef);
}
