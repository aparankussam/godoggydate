# Neighbarkhood Stage 4: picking and private chat

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Up for Grabs, Sitter Swap and Found a Pup the poster picks one member who asked, which opens a free private chat under Mine; the poster can pick again until the post closes as "Gifted to …", "Sorted" or "Reunited", and everyone else sees only "claimed".

**Architecture:** A pick is a new `pickCityPost` callable that writes `cityChats/{chatId}` (members, post snapshot, 7-day life) and marks the post with `pickedAtMs` and `chatId`, never the picked member's uid or name, so other members can't learn who was picked. Messages go only through a `sendCityChat` callable that runs the content filter and the links-and-contact check posts use before the write, like `replyCityPost`. Endings extend `updateCityPost`: the three pick endings need a live pick, every ending makes the chat read-only, delete and account deletion remove chats. Pure rules stay in `shared/cityFeed.ts` (mirrored); both apps get a pick screen, a chat screen, and a Private chats section in Mine.

**Tech Stack:** Firestore, Cloud Functions v1 (TypeScript), Expo Router (React Native), Next.js App Router, `node --test`, Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-11-29-neighbarkhood-conversations-design.md` (section 6, the Private chats part of 7, the pick and chat rows of 10, 11). Earlier plans: `docs/superpowers/plans/2026-11-29-neighbarkhood-stage-1.md`, `docs/superpowers/plans/2026-11-29-neighbarkhood-stage-3.md`.

## Scope

In: pick on `free_lend`, `sitter_swap`, `found_dog`; pick again (earlier chat ends); "Mark as gifted", "Sorted", "Reunited" and their outcome lines; the claimed state for others; "Pick who gets it" as the main action on the poster's card (in Mine and everywhere else); the pick-waiting mark on the Mine row; the private chat (free, filtered, links and phone numbers blocked, public-meeting tip, read-only on close, removed 7 days after the pick, report and block); Private chats in Mine; delete and account deletion remove chats; pushes "You’ve been picked" and "New message".

Not in stage 4: the Sitter Swap "Need a sitter" / "Can help" field and the "Yes please" answer (stage 5); the dog card (stage 2; the pick screen shows the dog inline and stage 2 makes it tappable).

Order of build is 3, 4, 2, 5 on this branch, released together. The web stage 3 screens are still being finished; Tasks 7 and 8 build on the files the stage 3 plan names (`web/components/neighbarkhood/Replies.tsx`, `web/app/app/pack/mine/page.tsx`).

## Rulings on gaps in the spec

1. **Who can be picked:** members whose current answer is `want` (Up for Grabs), `help` (Sitter Swap) or `mine` (Found a Pup, "Might be mine"). "Saw them too" is a witness, not a candidate.
2. **While a pick stands** the post takes no new one-taps from others (the server treats it as claimed: "This one is already taken care of."), so nobody asks for a thing that is spoken for. Existing answers stay and can be withdrawn, replies stay open, and the poster can pick again from the existing askers.
3. **The post never stores the picked member.** `pickedAtMs` and `chatId` only; the chat doc (members only) holds the names. Closing as gifted copies `giftedTo: { uid, dogName }` onto the post, because "Gifted to Mochi" is public by design.
4. **Server moderation of chat messages** is the filter inside `sendCityChat`, before the write, as stage 3 ruled for replies. No `onCreate` trigger. A report on a chat snapshots the chat and its last messages into `safetyEvidence`.
5. **Chat length and pace:** 500 characters a message, 200 messages a day per member, the "New message" push at most once every 10 minutes per chat per recipient.
6. **"Earlier chat ends"** means read-only with a line saying why; it is removed on the same 7-day clock. The earlier member gets no push.
7. **Blocking after a pick:** the chat disappears from Mine for both and sends are refused. The pick stands until the poster picks again or closes.
8. **A pick whose chat is deleted** (the picked member deleted their account) frees the post: `pickedAtMs: 0`, `chatId: null`, so the poster can pick again.
9. **The tip** shows the first time each chat opens on a device (key `neighbarkhood.chatTip.{chatId}`).
10. **Chat "new" in Mine** uses the same per-device Mine seen time as stage 3; no read receipts are stored.
11. **Indexes:** none new. Every chat query is one field on one collection (`memberUids` array-contains, `postId ==`, `expiresAtMs <`, messages by `createdAtMs`), which Firestore indexes on its own.

## Global Constraints

- Both apps: `mobile/` and `web/` ship the same behavior.
- `shared/cityFeed.ts` and `firebase/functions/src/cityFeedRules.ts` stay byte-identical from `export type PostTemplate` down; `shared/cityFeed.ts` has no imports.
- Clients never write `cityPosts`, `cityChats` or anything under them.
- The private chat never uses the match-chat paywall or any entitlement check.
- Chat text passes `checkContent` and `CONTACT_PATTERN` with the same message posts use: "Leave links and contact details out. Neighbors can reach you through a Pack Day or a match."
- A closed post shows for 24 hours with its outcome line. Lines: "Gifted to {dog}" (or "Gifted" when that member is blocked), "Sorted", "Reunited", plus stage 3's "Answered", "All clear", "Closed", "Cancelled". Sitter Swap and Found a Pup never name anyone.
- Blocking either way: neither can pick or be picked by the other, neither sees a chat with the other.
- Pushes: "You’ve been picked" and "New message" are `direct`, with `data` `{ type: 'cityChat', chatId, link: 'https://godoggydate.com/app/pack/chats/{chatId}' }`.
- Older builds keep working: `updateCityPost` `claim` still closes as "Closed" (and ends a chat); a picked post refuses their new one-taps with "This one is already taken care of."; they ignore the new fields.
- One pink action per screen. Glyphs, not emoji. Touch targets at least 44px, labels on every control.
- No deploy of rules, functions or either app without the owner's go-ahead.

## Review Focus

1. The poster picks someone else while the earlier member is typing: the earlier member's send is refused with "This chat is closed." and nothing is written (Task 2 test `pick again ends the earlier chat`).
2. A double tap on Pick: one chat. Picking the member already picked returns the same `chatId` (Task 2 test `picking the same member twice keeps one chat`; client ref guard in Tasks 6 and 8).
3. The picked member deletes their account: the poster is not stuck on "claimed" and can pick again (Task 3 test `account deletion removes chats and frees the pick`).
4. Either member blocks the other after the pick: sends refused, chat gone from both Mines (Task 2 test `blocked members can’t message`, Task 5 `loadMine` filter).
5. "Mark as gifted" with no pick, or after the chat was ended: refused with "Pick someone first." (Task 3 test `pick endings need a live pick`).

---

### Task 1: Shared rules for picks, pick endings and chats

**Files:**
- Modify: `shared/cityFeed.ts` (body copied to `firebase/functions/src/cityFeedRules.ts`)
- Test: `shared/cityFeed.test.ts`

**Interfaces — Produces:**

```ts
// CITY_FEED_LIMITS gains:
maxChatTextLength: 500, maxChatMessagesPerDay: 200,
chatLifeMs: 7 * 24 * 60 * 60 * 1000, chatPushGapMs: 10 * 60 * 1000,

export type PickEnding = 'gifted' | 'sorted' | 'reunited';
export type PostOutcome = 'answered' | 'all_clear' | 'closed' | 'cancelled' | PickEnding;
export type CloseAction = 'close' | 'answered' | 'all_clear' | 'cancel' | 'claim' | PickEnding;
// EndingAction (derived) now includes the pick endings.
export const PICK_KINDS: Partial<Record<PostTemplate, ResponseKind>>; // free_lend: 'want', sitter_swap: 'help', found_dog: 'mine'
export function pickEnding(template: PostTemplate): PickEnding | null;
// closeOutcome(t, a) returns a when a === pickEnding(t) (the server also checks the pick).
export function outcomeLine(outcome: PostOutcome, giftedName?: string): string;
export function postOutcomeLine(post: CityPost, blocked: ReadonlySet<string>): string; // giftedTo name unless blocked
// latestActivity's 'closed' text now uses postOutcomeLine.
export function pickWaiting(post: CityPost, nowMs: number): boolean; // pick template, open, live, no pick, count of PICK_KINDS kind > 0
export function pickConfirm(name: string, previousName: string | null): { title: string; body: string; confirm: string };
export function mineDetail(total: number, fresh: number, waiting: boolean): string;
// CityPost gains pickedAtMs (default 0), chatId?: string, giftedTo?: { uid: string; dogName: string }.

export interface ChatMessage { id: string; uid: string; dogName: string; text: string; createdAtMs: number }
export interface CityChat {
  id: string; postId: string; template: PostTemplate; postText: string;
  posterUid: string; posterDogName: string; pickedUid: string; pickedDogName: string; memberUids: string[];
  pickedAtMs: number; expiresAtMs: number; postExpiresAtMs: number;
  endedAtMs: number; endedReason?: 'repicked' | 'closed'; lastMessage?: ChatMessage;
}
export function toCityChat(id: string, data: Record<string, unknown>): CityChat;
export function toChatMessage(id: string, data: Record<string, unknown>): ChatMessage;
export function validateChatMessage(text: unknown): { ok: true; value: string } | { ok: false; message: string };
export function isChatOpen(chat: CityChat, nowMs: number): boolean; // endedAtMs 0, post and chat not expired
export function chatGate(input: { chat: CityChat; uid: string; nowMs: number; blocked: boolean }):
  { ok: true } | { ok: false; message: string };
export function chatClosedLine(chat: CityChat, uid: string, nowMs: number): string | null;
export function chatOther(chat: CityChat, uid: string): { uid: string; dogName: string };
export function isChatNew(chat: CityChat, uid: string, seenAtMs: number): boolean;
export const CHAT_TIP = 'Meeting up? Choose somewhere public, like a park or a coffee shop, and go in daylight.';
```

Exact copy added to `ENDINGS` (every confirm dialog's other button stays "Not now"), and the changed delete body:

| Action | label | title | body | confirm |
|---|---|---|---|---|
| `gifted` | Mark as gifted | Mark as gifted? | It shows as gifted to their dog for a day. Your chat turns read-only. | Close it |
| `sorted` | Sorted | All sorted? | It shows as Sorted for a day, with no names. Your chat turns read-only. | Close it |
| `reunited` | Reunited | Reunited? | It shows as Reunited for a day, with no names. Your chat turns read-only. | Close it |
| `delete` | Delete | Delete this post? | Its replies and any private chat go with it. This can’t be undone. | Delete |

`pickConfirm(name, null)`: title `Pick ${name}?`, body "A private chat opens with their human. Everyone else sees the post as claimed, without a name.", confirm "Pick". `pickConfirm(name, prev)`: same title, body `Your chat with ${prev} closes, and a new one opens with ${name}’s human.`, confirm "Pick".

`chatGate` order: not in `memberUids` → "This chat isn’t yours."; blocked → "You can’t message this member."; not open → "This chat is closed.". `chatClosedLine`: null when open; `endedReason === 'repicked'` → poster "You picked someone else, so this chat is closed.", picked member "The poster picked someone else, so this chat is closed."; otherwise "This post has ended, so the chat is read-only.". `isChatNew`: the last message is from the other member and newer than `seenAtMs`, or there is no message, `uid` is the picked member and `pickedAtMs > seenAtMs`. `mineDetail`: parts `${fresh} new` (when fresh > 0) and "Pick waiting" (when waiting) joined by " · "; with neither, "Nothing new" when total > 0, else "Your posts and walks".

- [ ] **Step 1: Write the failing tests** (reusing stage 3's `post` helper):

```ts
const chatData = { postId: 'p', template: 'free_lend', postText: 'Crate', posterUid: 'a', posterDogName: 'Otis',
  pickedUid: 'm', pickedDogName: 'Mochi', memberUids: ['a', 'm'], pickedAtMs: 100, expiresAtMs: 100 + 7 * DAY,
  postExpiresAtMs: 5000, endedAtMs: 0 };
const chat = (over: Record<string, unknown> = {}) => toCityChat('c', { ...chatData, ...over });

test('pick endings and outcome lines', () => {
  assert.equal(pickEnding('free_lend'), 'gifted'); assert.equal(pickEnding('sitter_swap'), 'sorted');
  assert.equal(pickEnding('found_dog'), 'reunited'); assert.equal(pickEnding('ask'), null);
  assert.equal(closeOutcome('free_lend', 'gifted'), 'gifted');
  assert.equal(closeOutcome('sitter_swap', 'gifted'), null);
  assert.equal(closeOutcome('ask', 'reunited'), null);
  assert.equal(outcomeLine('gifted', 'Mochi'), 'Gifted to Mochi'); assert.equal(outcomeLine('gifted'), 'Gifted');
  assert.equal(outcomeLine('sorted'), 'Sorted'); assert.equal(outcomeLine('reunited'), 'Reunited');
  const gifted = post({ template: 'free_lend', closedAtMs: 400, activityAtMs: 400, outcome: 'gifted', giftedTo: { uid: 'm', dogName: 'Mochi' } });
  assert.equal(postOutcomeLine(gifted, new Set()), 'Gifted to Mochi');
  assert.equal(postOutcomeLine(gifted, new Set(['m'])), 'Gifted');
  assert.equal(latestActivity(gifted, new Set(['m']))?.text, 'Gifted');
});

test('old posts read without pick fields', () => {
  const p = post();
  assert.equal(p.pickedAtMs, 0); assert.equal(p.chatId, undefined); assert.equal(p.giftedTo, undefined);
  assert.equal(post({ chatId: null }).chatId, undefined);
});

test('pick waiting', () => {
  const asked = { template: 'free_lend', responseCounts: { want: 1 } };
  assert.equal(pickWaiting(post(asked), 50), true);
  assert.equal(pickWaiting(post({ ...asked, pickedAtMs: 40, chatId: 'c' }), 50), false);
  assert.equal(pickWaiting(post({ template: 'free_lend', responseCounts: {} }), 50), false);
  assert.equal(pickWaiting(post({ template: 'found_dog', responseCounts: { seen: 2 } }), 50), false);
  assert.equal(pickWaiting(post({ ...asked, closedAtMs: 40, expiresAtMs: 40 }), 50), false);
  assert.equal(mineDetail(3, 2, true), '2 new · Pick waiting');
  assert.equal(mineDetail(3, 0, true), 'Pick waiting');
  assert.equal(mineDetail(3, 0, false), 'Nothing new');
  assert.equal(mineDetail(0, 0, false), 'Your posts and walks');
  assert.deepEqual(pickConfirm('Mochi', 'Rex'), { title: 'Pick Mochi?',
    body: 'Your chat with Rex closes, and a new one opens with Mochi’s human.', confirm: 'Pick' });
});

test('chat text and chat gate', () => {
  assert.deepEqual(validateChatMessage(' see  you '), { ok: true, value: 'see you' });
  assert.deepEqual(validateChatMessage('x'.repeat(501)), { ok: false, message: 'Keep it to 500 characters.' });
  assert.deepEqual(validateChatMessage(''), { ok: false, message: 'Write a few words first.' });
  const g = { chat: chat(), uid: 'm', nowMs: 200, blocked: false };
  assert.deepEqual(chatGate(g), { ok: true });
  assert.deepEqual(chatGate({ ...g, uid: 'z' }), { ok: false, message: 'This chat isn’t yours.' });
  assert.deepEqual(chatGate({ ...g, blocked: true }), { ok: false, message: 'You can’t message this member.' });
  assert.deepEqual(chatGate({ ...g, chat: chat({ endedAtMs: 150, endedReason: 'repicked' }) }), { ok: false, message: 'This chat is closed.' });
  assert.deepEqual(chatGate({ ...g, nowMs: 5000 }), { ok: false, message: 'This chat is closed.' });
  assert.equal(chatClosedLine(chat(), 'a', 200), null);
  assert.equal(chatClosedLine(chat({ endedAtMs: 150, endedReason: 'repicked' }), 'm', 200), 'The poster picked someone else, so this chat is closed.');
  assert.equal(chatClosedLine(chat({ endedAtMs: 150, endedReason: 'repicked' }), 'a', 200), 'You picked someone else, so this chat is closed.');
  assert.equal(chatClosedLine(chat({ endedAtMs: 150, endedReason: 'closed' }), 'a', 200), 'This post has ended, so the chat is read-only.');
  assert.deepEqual(chatOther(chat(), 'a'), { uid: 'm', dogName: 'Mochi' });
});

test('chat: what counts as new', () => {
  const msg = { id: 'x', uid: 'a', dogName: 'Otis', text: 'Hi', createdAtMs: 300 };
  assert.equal(isChatNew(chat({ lastMessage: msg }), 'm', 200), true);
  assert.equal(isChatNew(chat({ lastMessage: msg }), 'a', 200), false);
  assert.equal(isChatNew(chat({ lastMessage: msg }), 'm', 300), false);
  assert.equal(isChatNew(chat(), 'm', 50), true);
  assert.equal(isChatNew(chat(), 'a', 50), false);
});
```

- [ ] **Step 2: Run, expect failure** — `node --experimental-strip-types --no-warnings --test shared/cityFeed.test.ts` fails on the missing exports.
- [ ] **Step 3: Implement** the interfaces in `shared/cityFeed.ts`; copy the body to `cityFeedRules.ts`. `toCityPost` reads `chatId` only when it is a string and `giftedTo` only when it has string `uid` and `dogName`.
- [ ] **Step 4: Run, expect pass** (including the mirror test). `cd firebase/functions && npm run build` exits 0; `cd mobile && npx tsc --noEmit` and `cd web && npx tsc --noEmit` exit 0 (callers of `outcomeLine(post.outcome ?? 'closed')` switch to `postOutcomeLine(post, blocked)` now).
- [ ] **Step 5: Commit** — `git commit -m "feat: shared rules for picks, pick endings and private chats"`

### Task 2: Server: pick and chat messages

**Files:**
- Modify: `firebase/functions/src/cityFeed.ts`, `firebase/functions/src/index.ts:2432-2435`
- Test: `firebase/tests/functions/cityFeed.test.mjs` (new `describe('picks and private chats')`; `member()` gains `pick: call('pickCityPost')`, `chat: call('sendCityChat')`)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - callable `pickCityPost({ postId: string, uid: string }) => { chatId: string }`
  - callable `sendCityChat({ chatId: string, text: string }) => { messageId: string }`
  - doc `cityChats/{chatId}` = the `CityChat` fields (no `id`) plus `pushedAtMs: Record<uid, number>`; `postText` is `shorten(post.text, 120)`, `expiresAtMs = pickedAtMs + chatLifeMs`, `postExpiresAtMs = post.expiresAtMs`
  - doc `cityChats/{chatId}/messages/{messageId}` = `{ uid, dogName, text, createdAtMs }`
  - post fields `pickedAtMs`, `chatId`; quota field `chats` on `cityQuotas/{uid}_{day}`

- [ ] **Step 1: Write failing tests:**
  - `picking opens a chat and marks the post claimed without a name`: author posts `free_lend`, asker answers `want`; `pick({ postId, uid: asker })` → chat doc with `memberUids` both, `pickedDogName === 'Mochi'`, `endedAtMs === 0`; post `pickedAtMs > 0`, `chatId` set, no field on the post contains the asker's uid; `pushes` has `{ uid: asker, title: 'You’ve been picked', kind: 'direct' }` with `data.type === 'cityChat'`.
  - `pick refusals`: non-author → `permission-denied` "Only the poster can pick."; `ask` post → `invalid-argument` "This post doesn’t take a pick."; member with no `want` answer, or only `seen` on `found_dog` → `failed-precondition` "That neighbor isn’t asking anymore."; blocked either way → "You can’t pick this member."; closed post → "This post has ended."; picking yourself → `invalid-argument` "Pick someone else."
  - `picking the same member twice keeps one chat`: second call returns the same `chatId`; one doc in `cityChats` with that `postId`.
  - `pick again ends the earlier chat`: pick A, then B → A's chat `endedAtMs > 0`, `endedReason === 'repicked'`; A's `chat({ chatId: chatA, text: 'hi' })` → "This chat is closed."; no message under chat A.
  - `a picked post refuses new answers from others`: a third member `respond({ postId, kind: 'want' })` → "This one is already taken care of."; the asker's `respond({ postId, kind: null })` succeeds; `reply` still succeeds.
  - `chat messages: saved, filtered, pushed once per ten minutes`: poster sends "See you at 5" → message doc, chat `lastMessage.text`; picked member pushed `direct` title "New message", body "Otis: See you at 5"; a second message within 10 minutes pushes nobody; `call me 555 123 4567` and `www.example.com` → the contact message; a third member → `permission-denied` "This chat isn’t yours."; quota seeded `chats: 200` → `resource-exhausted` "You’ve sent a lot of messages today. Try again tomorrow."
  - `blocked members can’t message`: seed `blocks/{picked}/blocked/{poster}` → poster's send fails "You can’t message this member."
- [ ] **Step 2: Run, expect failure** (emulators as in the stage 3 plan, Task 2 Step 2): `pickCityPost` not found.
- [ ] **Step 3: Implement `pickCityPost`.** Validate ids (`isPostId`). Read the target's `dogs/{uid}` and the poster's `blockedSet`. One transaction reading the post, `cityResponses/{target}` and the current chat (when `post.chatId`): author check; `PICK_KINDS[template]` or refuse; `closedAtMs`, `claimed` or expired → "This post has ended."; answer kind must equal `PICK_KINDS[template]`; current chat's `pickedUid === target` and not ended → return its id; else create `cityChats/{auto}`, set the old chat `{ endedAtMs: now, endedReason: 'repicked' }`, update the post `{ pickedAtMs: now, chatId }`. After commit push the picked member `direct`: title "You’ve been picked", body `${post.authorDogName}’s human picked you for their ${label} post. Say hi in your private chat.` Push failures are logged, never thrown.
- [ ] **Step 4: Implement `sendCityChat`.** `validateChatMessage`, then `assertCleanText`. Read the sender's dog and `blockedSet` first. One transaction on chat and quota: missing chat → `not-found` "That chat is gone."; non-member → `permission-denied` with the `chatGate` message, other gate failures `failed-precondition`; `chats >= maxChatMessagesPerDay` → `resource-exhausted` above; write the message, `quota.chats + 1`, chat `lastMessage`, and `pushedAtMs.{other}: now` when `now - (pushedAtMs[other] ?? 0) >= chatPushGapMs`. After commit push the other member `direct`: title "New message", body `${dogName}: ${shorten(text, 100)}`.
- [ ] **Step 5: `respondCityPost`:** pass `claimed: post.claimed === true || Number(post.pickedAtMs ?? 0) > 0` to `responseGate` (only there; `replyGate` keeps `post.claimed`). Export both callables in `index.ts`. Add a `pushChat(uid, chatId, title, body)` next to `pushPost` with the Global Constraints `data`.
- [ ] **Step 6: Run, expect pass;** `npm run build` exits 0.
- [ ] **Step 7: Commit** — `git commit -m "feat: picks and private chat messages on the server"`

### Task 3: Server: pick endings, chat cleanup, deletion and report evidence

**Files:**
- Create: `firebase/functions/src/cityChats.ts`
- Modify: `firebase/functions/src/cityFeed.ts`, `firebase/functions/src/accountCleanup.ts` (after the replies block, ~line 213), `firebase/functions/src/index.ts` (`onReportCreated`, ~1588-1705)
- Test: `firebase/tests/functions/cityFeed.test.mjs`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces: `export async function deleteCityChat(db: FirebaseFirestore.Firestore, chatId: string): Promise<void>` — recursively deletes the chat; when its post still has `chatId === chatId`, sets the post `{ pickedAtMs: 0, chatId: null }`. Like `cityReplies.ts`, no firebase-admin import and no `FieldValue`. `safetyEvidence/{reportId}.cityChat` = `{ chat, messages }`.

- [ ] **Step 1: Write failing tests:**
  - `pick endings need a live pick`: `gifted` on an unpicked `free_lend` → `failed-precondition` "Pick someone first."; `sorted` on `free_lend` → `invalid-argument` "That doesn’t fit this post."
  - `gifted names the dog, sorted and reunited don’t, and the chat turns read-only`: pick then `gifted` → post `outcome === 'gifted'`, `giftedTo` `{ uid: asker, dogName: 'Mochi' }`, chat `endedReason === 'closed'`; `sorted` on a picked `sitter_swap` and `reunited` on a picked `found_dog` → no `giftedTo`.
  - `any ending closes the chat, including claim from older builds`: picked post, `claim` → `outcome === 'closed'`, chat `endedAtMs > 0`.
  - `delete removes the post’s chats`: two picks (two chats), `delete` → no `cityChats` doc with that `postId`, no messages left.
  - `hourly cleanup removes chats 7 days after the pick`: seed a chat with `expiresAtMs = now - 1` and one message → gone after `cleanupCityFeed`; a chat with `expiresAtMs = now + HOUR` stays.
  - `account deletion removes chats and frees the pick`: picked member deleted with `deleteUserData` → chat gone, post `pickedAtMs === 0`, `chatId === null`; `dryRun: true` first deletes nothing.
  - `a report on a private chat keeps the chat as evidence`: report with `chatId` → `evidence.cityChat.chat.postId`, `evidence.cityChat.messages[0].text`.
- [ ] **Step 2: Run, expect failure.**
- [ ] **Step 3: Endings in `updateCityPost`.** Add `'gifted'`, `'sorted'`, `'reunited'` to `UPDATE_ACTIONS`. In the close transaction also read the chat when `post.chatId`; for a pick ending, refuse "Pick someone first." when there is no chat or it has `endedAtMs`; on any close set the chat `{ endedAtMs: now, endedReason: 'closed' }` and, for `gifted`, add `giftedTo: { uid: chat.pickedUid, dogName: chat.pickedDogName }` to the post update. On `delete`, after the post is gone, `deleteCityChat` every `cityChats` doc `where('postId','==',postId)`.
- [ ] **Step 4: `cleanupCityFeed`:** `cityChats` `where('expiresAtMs','<',now).limit(400)`, `deleteCityChat` each, failures warned.
- [ ] **Step 5: Account deletion:** `cityChats` `where('memberUids','array-contains',uid)`, `deleteCityChat` each unless `dryRun`, in a try/catch warned like the replies block. `cityQuotas` need nothing (they expire in two days).
- [ ] **Step 6: Report evidence.** In `onReportCreated` read `chatId` (through `isSafeDocId`); when set, save `evidence.cityChat = { chat, messages }` (chat doc or null, newest `REPORT_EVIDENCE_MESSAGES` messages by `createdAtMs` desc). The alert's `where` reads `private chat ${chatId}`.
- [ ] **Step 7: Run tests, expect pass;** build exits 0.
- [ ] **Step 8: Commit** — `git commit -m "feat: pick endings, chat cleanup and chat evidence"`

### Task 4: Rules

**Files:**
- Modify: `firestore.rules` (after the `cityResponses` collection-group match, ~line 736; `reports` create, ~line 825)
- Test: `firebase/tests/firestore.rules.test.mjs` (new `describe('cityChats')`)

**Interfaces — Produces:** chat members read `cityChats/{chatId}` and list `where('memberUids','array-contains', me)`; members read `messages`; no client writes; reports may carry `chatId`.

- [ ] **Step 1: Write failing tests:** seed `cityChats/c1` with `memberUids: ['a','m']` and `cityChats/c1/messages/x1`. `m` can `getDoc` the chat and `getDocs(collection(db,'cityChats/c1/messages'))`; `z` can do neither; `m` can `getDocs(query(collection(db,'cityChats'), where('memberUids','array-contains','m')))`, the same query for `'a'` run by `m` fails; any client create, update or delete of a chat or message fails; `a` can create a report with `chatId: 'c1'`; a `chatId` of 129 characters fails.
- [ ] **Step 2: Run** with the emulator up: `cd firebase/tests && npm test`. Expect the new allow cases to fail.
- [ ] **Step 3: Implement:**

```
// Private chats opened by a pick (pickCityPost / sendCityChat in cityFeed.ts).
match /cityChats/{chatId} {
  allow read:  if isSignedIn() && request.auth.uid in resource.data.memberUids;
  allow write: if false;
  match /messages/{messageId} {
    allow read:  if isSignedIn()
                 && request.auth.uid in get(/databases/$(database)/documents/cityChats/$(chatId)).data.memberUids;
    allow write: if false;
  }
}
```

and `&& okStr(request.resource.data.get('chatId', null), 128)` in the `reports` create rule. No index changes (ruling 11).
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** — `git commit -m "feat: rules for private chats"`

### Task 5: Client data layer (both libs)

**Files:**
- Modify: `mobile/lib/cityFeed.ts`, `web/lib/cityFeed.ts`, `mobile/lib/discover.ts:92` and `web/lib/discover.ts:76` (export `milesBetween`), `mobile/lib/push.ts` (`routeForNotification`), `mobile/lib/reports.ts` and `web/components/ReportProfileMenu.tsx` (`chatId?: string`, written into the report like `postId`)

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces (identical names in both libs):

```ts
pickCityPost(postId: string, pickedUid: string): Promise<{ chatId: string } | { error: string }>
sendCityChat(chatId: string, text: string): Promise<string | null>          // error message or null
loadPickCandidates(post: CityPost, uid: string, blocked: ReadonlySet<string>):
  Promise<Array<{ uid: string; dog?: PackDayAttendee /* web: Attendee */; miles: number | null; reply?: CityReply }>>
loadChat(chatId: string): Promise<CityChat | null>                            // null when gone or unreadable
subscribeChat(chatId: string, onChat: (chat: CityChat | null) => void, onError: (e: unknown) => void): Unsubscribe
subscribeChatMessages(chatId: string, onMessages: (m: ChatMessage[]) => void, onError: (e: unknown) => void): Unsubscribe
readChatTipSeen(chatId: string): Promise<boolean>; markChatTipSeen(chatId: string): void // key 'neighbarkhood.chatTip.{chatId}'
// loadMine also returns chats: CityChat[]
```

- [ ] **Step 1: Implement.**
  - `sendCityChat` checks `validateChatMessage` and `checkContent` before calling, as `replyCityPost` does; errors through `packDayErrorMessage(error, 'We couldn’t send that. Check your connection and try again.')`. `pickCityPost` uses `'We couldn’t make that pick. Check your connection and try again.'`
  - `loadPickCandidates`: `loadResponses` names with kind `PICK_KINDS[post.template]`, `loadDogCards` for them, `loadReplies` for each one's newest reply, `milesBetween(ownDog, theirDog)` (null when it returns -1); ordered by the newest reply first, then name.
  - `subscribeChatMessages`: `orderBy('createdAtMs','desc'), limit(200)`, reversed, as `subscribePackDayMessages`.
  - `loadMine`: adds `getDocs(query(collection(db,'cityChats'), where('memberUids','array-contains',uid), limit(50)))`, keeps chats with `expiresAtMs > now` whose other member is not blocked, sorted by `lastMessage?.createdAtMs ?? pickedAtMs` desc.
  - `routeForNotification`: `case 'cityChat': return chatId ? \`/pack/chats/${encodeURIComponent(chatId)}\` : '/pack/mine';` and the doc comment line `cityChat { chatId } -> that private chat`.
- [ ] **Step 2: Verify** — `cd mobile && npx tsc --noEmit`; `cd web && npx tsc --noEmit`, both exit 0. Against the emulator, `loadMine` returns the chat after a pick for both members, and not for either once one blocks the other.
- [ ] **Step 3: Commit** — `git commit -m "feat: picks and private chats on the client"`

### Task 6: iPhone pick screen and the poster's card

**Files:**
- Create: `mobile/app/pack/pick/[id].tsx`
- Modify: `mobile/components/neighbarkhood/PostCard.tsx`, `mobile/components/neighbarkhood/FrontScreen.tsx`

**Interfaces:**
- Consumes: Task 5.
- Produces: route `/pack/pick/[id]`.

- [ ] **Step 1: Pick screen.** `BackHeader` "Pick who gets it". A heading by template: `free_lend` "Dogs who’d like it", `sitter_swap` "Neighbors who can help", `found_dog` "Might be theirs". One `Paper` row per `loadPickCandidates` entry: `DogPhoto`, name, `${breed} · ${ageLabel(age)}`, `${miles} mi away` when known, the newest reply as `“${shorten(text, 80)}”`, and a `PaperButton` "Pick" (the current pick shows "Picked", selected and disabled; the current pick is the chat's `pickedUid`, read with `loadChat(post.chatId)`). "Pick" opens `Alert.alert(title, body, [{ text: 'Not now', style: 'cancel' }, { text: confirm, onPress }])` from `pickConfirm(name, currentPickName)`. A `pickingRef` blocks a second pick until the first returns; on success `emitPostChanged` with `pickedAtMs`/`chatId` set and `router.replace('/pack/chats/[id]')`; errors in an `Alert`. Empty: "Nobody has asked yet." Not the poster, or the post closed: "This post doesn’t take a pick right now." with Back.
- [ ] **Step 2: `PostCard`.**
  - Own open post with `pickEnding(template)`: no pick → main control `PaperButton` "Pick who gets it" (icon `hand-pointing-right`) to `/pack/pick/[id]`; with a pick → the line `You picked ${chat.pickedDogName}` (from `loadChat(post.chatId)`, hidden until read), then `ending(pickEnding)` as the main control and "Open chat" (icon `chat-outline`) to `/pack/chats/[id]`; "More" adds "Pick someone else" (to the pick screen) before `moreEndings`.
  - Others: the time line's `claimed` also when `pickedAtMs > 0`, and the answer filter hides options when `post.claimed || post.pickedAtMs > 0` (their own answer stays so it can be withdrawn).
  - Closed: the strip uses `postOutcomeLine(post, blocked)`.
- [ ] **Step 3: Front screen.** The Mine row detail is `mineDetail(total, fresh, waiting)` where `total` counts posts, joined posts and chats, `fresh` adds `isChatNew(chat, uid, seenAt)`, and `waiting` is any own post with `pickWaiting(post, Date.now())`.
- [ ] **Step 4: Verify** — `cd mobile && npx tsc --noEmit && npx eslint components/neighbarkhood app/pack/pick` exit 0. Simulator with three emulator accounts: two ask for an Up for Grabs item; the Mine row says "Pick waiting"; pick one, the third account sees "claimed" and no "I’d like it"; pick the other, then "Mark as gifted" shows "Gifted to {name}" to the third account; a quick double tap on "Pick" makes one chat.
- [ ] **Step 5: Commit** — `git commit -m "feat: iPhone pick screen and claimed posts"`

### Task 7: iPhone private chat and Mine

**Files:**
- Create: `mobile/app/pack/chats/[id].tsx`
- Modify: `mobile/app/pack/mine.tsx`

**Interfaces:**
- Consumes: Tasks 5 and 6.
- Produces: route `/pack/chats/[id]`.

- [ ] **Step 1: Chat screen.** `subscribeChat` and `subscribeChatMessages`; `chatOther(chat, uid)` is the header title, with the line `${POST_TEMPLATES[chat.template].label}: ${shorten(chat.postText, 60)}` opening `/pack/post/[id]`. On first open per device (`readChatTipSeen`), a `Slip` with `CHAT_TIP` and a "Got it" button that calls `markChatTipSeen`. Messages as bubbles (own on the right), each with its time; empty: "Say hi and sort out the details here." Composer while `isChatOpen`: `TextInput` placeholder "Write a message", `maxLength` 500, counter `${n}/500`, "Send" `PaperButton`, a `sendingRef` against double sends, errors in an `Alert`. Closed: `chatClosedLine` in a `Slip`, then "Chats are removed 7 days after the pick." Header "Report or block" (icon `flag`): `openReportSheet({ reporterId: uid, targetUserId: other.uid, source: 'cityfeed', postId: chat.postId, chatId: chat.id }, { name: \`${other.dogName}’s human\`, onBlocked: goBack })`. For the poster while open: `ENDINGS[pickEnding]` and `ENDINGS.close` buttons with the stage 3 confirm dialog, calling `updateCityPost(chat.postId, action)` then `emitPostChanged` with the reloaded post. Chat gone (`null`) or blocked other member: "This chat is gone." with Back. No paywall or entitlement code on this screen.
- [ ] **Step 2: Mine.** A third section "Private chats" after "You’re in". Rows: other dog's photo (`loadDogCards`) and name, `${label} · ${isChatOpen ? 'Open' : 'Closed'}`, `${lastMessage.dogName}: ${shorten(lastMessage.text, 60)}` or "No messages yet", a `Tag` "New" when `isChatNew` (computed with the seen time read before `markMineSeen`), tap → the chat; `accessibilityLabel` `Private chat with ${name}, ${status}`. Empty: "When you pick someone, or someone picks you, your chat shows up here."
- [ ] **Step 3: Verify** — typecheck and eslint as in Task 6 plus `app/pack/chats app/pack/mine.tsx`. Simulator: after a pick both accounts see the chat in Mine; the tip shows once; a phone number is refused with the contact message; tapping the "New message" push opens the chat; after "Mark as gifted" the composer is gone and the closed line shows; picking someone else shows the earlier member "The poster picked someone else, so this chat is closed."; blocking from the chat removes it from Mine.
- [ ] **Step 4: Commit** — `git commit -m "feat: iPhone private chat and Mine chats"`

### Task 8: Web pick page, poster's card, private chat and Mine

**Files:**
- Create: `web/app/app/pack/pick/[id]/page.tsx`, `web/app/app/pack/chats/[id]/page.tsx`
- Modify: `web/components/neighbarkhood/PostCard.tsx`, `web/components/neighbarkhood/FrontScreen.tsx`, `web/app/app/pack/mine/page.tsx`

Same interfaces, copy and states as Tasks 6 and 7. Confirms use the in-page dialog stage 3 built for endings (focus moved in and back); "Pick", "Send" and "Open chat" are `btn-secondary`; the counter has `aria-live="polite"`; the message list is a `role="log"` with `aria-live="polite"`; the tip is dismissed with a "Got it" button and remembered in `localStorage` (in try/catch). Signed out: `SignInGate`. The chat page also reloads on `visibilitychange` like stage 3's front screen.

- [ ] **Step 1: Build** to the Task 6 and Task 7 lists.
- [ ] **Step 2: Verify** — shared tests (`node --experimental-strip-types --no-warnings --test shared/*.test.ts`), functions build, `cd firebase/tests && npm test && npm run test:functions`, mobile typecheck, `cd web && npm run lint && npx tsc --noEmit && npm run build`: all exit 0. Restart the web dev server after the build. In the browser at 375px and 1280px with two accounts in two windows: pick, chat both ways, see "claimed" from a third account, mark as gifted, report the chat and see `chatId` and `safetyEvidence/{id}.cityChat` in the emulator.
- [ ] **Step 3: Commit** — `git commit -m "feat: web picks and private chat"`

---

## Release notes for the combined release (owner's go-ahead only)

1. Rules (adds `cityChats` and the report `chatId`). No index changes.
2. Functions. Older builds keep working: their payloads are unchanged, their "Mark claimed" closes a picked post, and a picked post (other than Found a Pup) refuses their new one-taps with a message.
3. Web, then the iPhone build.

Get the iPhone build approved and held for manual release first; then deploy rules, functions, web and release the iPhone build the same day. Older iPhone builds receive the pick notification but have no chat screen.
