// firebase/functions/src/cityChats.ts
// Removing a private chat (cityChats/{chatId} and its messages), shared by post
// delete, the hourly cleanup and account deletion. Like ./cityReplies it never
// imports firebase-admin or uses FieldValue sentinels, so the admin delete
// script can run it with its own copy of the library.

/** Deletes the chat and its messages. When its post still points at it, frees
 *  the pick so the poster isn't stuck on "claimed" and can pick again. */
export async function deleteCityChat(db: FirebaseFirestore.Firestore, chatId: string): Promise<void> {
  const chatRef = db.doc(`cityChats/${chatId}`);
  const postId = (await chatRef.get()).get('postId');
  if (typeof postId === 'string' && postId && !postId.includes('/')) {
    const postRef = db.doc(`cityPosts/${postId}`);
    await db.runTransaction(async (tx) => {
      const post = await tx.get(postRef);
      if (post.exists && post.get('chatId') === chatId) tx.update(postRef, { pickedAtMs: 0, chatId: null });
    });
  }
  await db.recursiveDelete(chatRef);
}
